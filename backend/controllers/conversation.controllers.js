
const Conversation = require("../models/Conversation");
const Customer = require("../models/Customer");
const mongoose = require("mongoose");
const {
  emitToExpertSystem
} = require("../services/socket.services");

/**
 * Helper: Build a consistent Customer payload for Socket.IO events.
 */
function buildCustomerPayload(customer) {
  return {
    eventId: `customer:${customer._id}:${customer.updatedAt.getTime()}`,
    customerId: customer._id.toString(),
    expertSystemID: customer.expertSystemID.toString(),
    customer: {
      _id: customer._id.toString(),
      phone: customer.phone,
      name: customer.name,
      intent: customer.intent,
      leadScore: customer.leadScore,
      totalMessages: customer.totalMessages,
      lastInteraction: customer.lastInteraction
    }
  };
}

/**
 * 1. Fetches all conversations merged with customer metrics
 * for the dashboard list view.
 */
async function getAllConversations(req, res) {
  try {
    const { expertSystemID } = req.query;

    console.log(
      `🔍 [Dashboard API] Fetching conversations. Query expertSystemID: ${expertSystemID}`
    );

    const matchStage = {};

    if (expertSystemID) {
      matchStage.expertSystemID = mongoose.Types.ObjectId.isValid(expertSystemID)
        ? new mongoose.Types.ObjectId(expertSystemID)
        : expertSystemID;
    }

    const pipeline = await Conversation.aggregate([
      { $match: matchStage },
      {
        $addFields: {
          cleanedConvPhone: {
            $replaceAll: {
              input: { $ifNull: ["$customerPhone", ""] },
              find: "+",
              replacement: ""
            }
          }
        }
      },
      {
        $lookup: {
          from: "customers",
          let: {
            convPhone: "$cleanedConvPhone",
            expertId: "$expertSystemID"
          },
          pipeline: [
            {
              $addFields: {
                cleanedCustPhone: {
                  $replaceAll: {
                    input: { $ifNull: ["$phone", ""] },
                    find: "+",
                    replacement: ""
                  }
                }
              }
            },
            {
              $match: {
                $expr: {
                  $and: [
                    { $eq: ["$cleanedCustPhone", "$$convPhone"] },
                    { $eq: ["$expertSystemID", "$$expertId"] }
                  ]
                }
              }
            }
          ],
          as: "customerProfile"
        }
      },
      {
        $unwind: {
          path: "$customerProfile",
          preserveNullAndEmptyArrays: true
        }
      },
      {
        $project: {
          _id: 1,
          customerPhone: 1,
          expertSystemID: 1,
          messages: 1,
          intent: {
            $ifNull: ["$customerProfile.intent", "New Lead"]
          },
          totalMessages: {
            $ifNull: [
              "$customerProfile.totalMessages",
              { $size: { $ifNull: ["$messages", []] } }
            ]
          },
          lastInteraction: {
            $ifNull: ["$customerProfile.lastInteraction", "$updatedAt"]
          },
          name: {
            $ifNull: ["$customerProfile.name", "Anonymous Prospect"]
          },
          avatarSeed: {
            $ifNull: ["$customerProfile.avatarSeed", 0]
          }
        }
      },
      { $sort: { lastInteraction: -1 } }
    ]);

    console.log(
      `✅ [Dashboard API] Pipeline completed. Total retrieved: ${pipeline.length}`
    );

    return res.status(200).json(pipeline);
  } catch (error) {
    console.error("💥 Error aggregating dashboard conversations:", error);

    return res.status(500).json({
      error: "Failed to load pipeline records."
    });
  }
}

/**
 * 2. Fetches a specific conversation and its detailed customer information.
 */
async function getConversationById(req, res) {
  try {
    const { id } = req.params;

    if (!id || !mongoose.Types.ObjectId.isValid(id)) {
      return res.status(400).json({
        error: "Valid Conversation ID is required."
      });
    }

    const conversation = await Conversation.findById(id);

    if (!conversation) {
      return res.status(404).json({
        error: "Conversation not found."
      });
    }

    const cleanedPhone = (conversation.customerPhone || "").replace(/^\+/, "");

    const customer = await Customer.findOne({
      expertSystemID: conversation.expertSystemID,
      $or: [
        { phone: conversation.customerPhone },
        { phone: cleanedPhone },
        { phone: `+${cleanedPhone}` }
      ]
    });

    const detailedConversation = {
      ...conversation.toObject(),
      customerProfile: customer || null,
      metrics: {
        totalMessages:
          customer?.totalMessages || conversation.messages?.length || 0,
        lastInteraction:
          customer?.lastInteraction || conversation.updatedAt,
        intent: customer?.intent || "New Lead",
        name: customer?.name || "Anonymous Prospect"
      }
    };

    return res.status(200).json(detailedConversation);
  } catch (error) {
    console.error("💥 Error fetching conversation details:", error);

    return res.status(500).json({
      error: "Failed to load conversation details."
    });
  }
}

/**
 * 3. Handles manual response overrides submitted from the web CRM.
 * Saves the message, updates Customer metrics, and emits live events.
 */
async function sendManualReply(req, res) {
  try {
    const { id } = req.params;
    const { text } = req.body;

    if (!text || !text.trim()) {
      return res.status(400).json({
        error: "Reply body content cannot be empty."
      });
    }

    if (!mongoose.Types.ObjectId.isValid(id)) {
      return res.status(400).json({
        error: "Valid Conversation ID is required."
      });
    }

    const conversation = await Conversation.findById(id);

    if (!conversation) {
      return res.status(404).json({
        error: "Target conversation channel missing."
      });
    }

    const io = req.app.get("io");

    const adminMessageObj = {
      sender: "bot",
      text: text.trim(),
      timestamp: new Date()
    };

    conversation.messages.push(adminMessageObj);
    await conversation.save();

    // Update the matching Customer document.
    const cleanedPhone = (conversation.customerPhone || "").replace(/^\+/, "");

    const customer = await Customer.findOneAndUpdate(
      {
        expertSystemID: conversation.expertSystemID,
        $or: [
          { phone: conversation.customerPhone },
          { phone: cleanedPhone },
          { phone: `+${cleanedPhone}` }
        ]
      },
      {
        $inc: { totalMessages: 1 },
        $set: { lastInteraction: adminMessageObj.timestamp }
      },
      {
        new: true,
        runValidators: true
      }
    );

    // Get the actual saved embedded message, including its MongoDB _id.
    const savedMessage =
      conversation.messages[conversation.messages.length - 1];

    const messageId = savedMessage._id.toString();
    const conversationId = conversation._id.toString();

    // 1. Notify dashboard of the new manual message.
    emitToExpertSystem(
      io,
      conversation.expertSystemID,
      "new_live_message",
      {
        eventId: `message:${messageId}`,
        message: {
          _id: messageId,
          text: savedMessage.text,
          sender: savedMessage.sender,
          timestamp: savedMessage.timestamp
        },
        conversationId,
        customerPhone: conversation.customerPhone,
        isNewConversation: false
      }
    );

    // 2. Notify dashboard that the conversation changed.
    emitToExpertSystem(
      io,
      conversation.expertSystemID,
      "conversation_updated",
      {
        eventId: `conversation:${conversationId}:manual:${messageId}`,
        conversationId,
        customerPhone: conversation.customerPhone
      }
    );

    // 3. Notify dashboard of updated Customer metrics.
    if (customer) {
      emitToExpertSystem(
        io,
        conversation.expertSystemID,
        "customer_updated",
        buildCustomerPayload(customer)
      );
    }

    return res.status(201).json(adminMessageObj);
  } catch (error) {
    console.error("💥 Manual response registration failed:", error);

    return res.status(500).json({
      error: "Failed to process outbound message payload."
    });
  }
}

module.exports = {
  getAllConversations,
  getConversationById,
  sendManualReply
};
