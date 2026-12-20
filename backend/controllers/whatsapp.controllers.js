// server/controllers/whatsapp.controller.js
const User = require("../models/User");
const Conversation = require("../models/Conversation");
const Customer = require("../models/Customer");
const PendingAIResponse = require("../models/PendingAIResponse");
const aiService = require("../services/ai.services");
const mongoose = require("mongoose");
const twilio = require("twilio");

const {
  emitToExpertSystem,
} = require("../services/socket.services");


// Core Architectural Utility & Service Imports
const { normalize } = require("../utils/normalize");
const { retrieveAnswerPipeline } = require("../services/retrieval.service");

// Initialize Twilio REST Client for asynchronous message delivery
const twilioClient = twilio(process.env.TWILIO_ACCOUNT_SID, process.env.TWILIO_AUTH_TOKEN);

// Your actual business WhatsApp number
const BUSINESS_WHATSAPP_NUMBER = process.env.BUSINESS_WHATSAPP_NUMBER || "+919871265404"; // FIXED: Use your actual business number
const TWILIO_SANDBOX_NUMBER = "+14155238886";


// function used to emit socket io events for both bot msgs and the customer msgs
function emitConversationMessage(
  io,
  expertSystemID,
  conversation,
  message,
  isNewConversation = false
) {
  try {
    if (!io || !expertSystemID || !conversation || !message?._id) {
      console.warn("⚠️ Skipping Socket.IO message event: missing data");
      return;
    }

    const messageId = message._id.toString();
    const conversationId = conversation._id.toString();

    const payload = {
      eventId: `message:${messageId}`,
      message: {
        _id: messageId,
        text: message.text,
        sender: message.sender,
        timestamp: message.timestamp,
      },
      conversationId,
      customerPhone: conversation.customerPhone,
      isNewConversation,
    };

    emitToExpertSystem(
      io,
      expertSystemID,
      "new_live_message",
      payload
    );

    emitToExpertSystem(
      io,
      expertSystemID,
      isNewConversation ? "conversation_created" : "conversation_updated",
      {
        eventId: `conversation:${conversationId}:message:${messageId}`,
        conversationId,
        customerPhone: conversation.customerPhone,
      }
    );

    console.log(
      `📡 Socket event emitted | Sender: ${message.sender} | Message: ${messageId}`
    );
  } catch (error) {
    console.error("❌ Socket.IO emit failed:", error.message);
  }
}


/**
 * Upgraded Substring/Keyword checker that only matches whole words
 */
function isLowSignalMessage(text) {
  const normalizedText = normalize(text);
  if (!normalizedText) return true;

  const lowSignalPhrases = ["ok", "okay", "thanks", "thank you", "bye", "hi", "hello", "hey", "peeps"];
  
  const words = normalizedText.split(/\s+/);
  const isOnlyGreetings = words.every(word => lowSignalPhrases.includes(word));
  
  return isOnlyGreetings;
}

/**
 * Helper function to send immediate synchronous TwiML responses for fast-path matches
 */
async function sendTwiMLReply(
  res,
  replyText,
  conversation,
  io,
  activeSystemID
) {
  try {
    const botMessageObj = { 
      sender: "bot", 
      text: replyText,
      timestamp: new Date()
    };
    
    conversation.messages.push(botMessageObj);
    await conversation.save();
    const savedBotMessage =
      conversation.messages[conversation.messages.length - 1];

    emitConversationMessage(
      io,
      activeSystemID,
      conversation,
      savedBotMessage
    );
    console.log(`💾 [Fast Path] Bot message saved. Total messages: ${conversation.messages.length}`);

    const escapedReply = replyText
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&apos;');

    res.set('Content-Type', 'text/xml');
    return res.send(`<?xml version="1.0" encoding="UTF-8"?><Response><Message>${escapedReply}</Message></Response>`);
  } catch (error) {
    console.error("❌ Error in sendTwiMLReply:", error);
    res.set('Content-Type', 'text/xml');
    return res.send(`<?xml version="1.0" encoding="UTF-8"?><Response><Message>Hello! How can I help you?</Message></Response>`);
  }
}

/**
 * Helper function to send outbound messages via Twilio REST API
 */
async function sendOutboundMessage(toNumber, fromNumber, body) {
  try {
    // CRITICAL: toNumber = customer, fromNumber = business
    const formattedTo = toNumber.startsWith('whatsapp:') ? toNumber : `whatsapp:${toNumber}`;
    const formattedFrom = fromNumber.startsWith('whatsapp:') ? fromNumber : `whatsapp:${fromNumber}`;
    
    console.log(`📤 Sending outbound message:`);
    console.log(`   From (Business): ${formattedFrom}`);
    console.log(`   To (Customer): ${formattedTo}`);
    console.log(`   Body: ${body.substring(0, 50)}...`);

    const message = await twilioClient.messages.create({
      from: formattedFrom,  // This MUST be your business number or sandbox
      to: formattedTo,      // This is the customer's number
      body: body
    });

    console.log(`✅ Message sent successfully! SID: ${message.sid}`);
    return message;
  } catch (error) {
    console.error(`❌ Failed to send outbound message:`, error);
    throw error;
  }
}

/**
 * Background out-of-band processing worker 
 */
async function processSlowResponseInBackground({
  messageText,
  activeSystemID,
  customerPhone,
  businessPhone,
  conversation,
  customer,
  io,
}){
  try {
    console.log("DB Search Param ->", { 
      activeSystemID: activeSystemID.toString(), 
      messageText 
    });

    // 1. Execute Pipeline: Exact Text & Semantic Embeddings Tiers
    console.log(`🔍 [Async Background] Running Multi-Tier Retrieval Pipeline for System ID: ${activeSystemID}...`);
    const pipelineResult = await retrieveAnswerPipeline(activeSystemID, messageText);

    let finalReply = null;

    if (pipelineResult && pipelineResult.found) {
      console.log(`🎯 [Async Background] Match resolved via verified pipeline tier: [${pipelineResult.source}]`);
      finalReply = pipelineResult.answer;
      
      conversation.messages.push({ 
        sender: "bot", 
        text: finalReply,
        timestamp: new Date()
      });
      await conversation.save();

      const savedBotMessage =
        conversation.messages[conversation.messages.length - 1];

      emitConversationMessage(
        io,
        activeSystemID,
        conversation,
        savedBotMessage
      );

      console.log("📡 Live bot response emitted successfully");

      // CRITICAL FIX: Send FROM business TO customer
      const fromNumber = TWILIO_SANDBOX_NUMBER;
      const toNumber = customerPhone;
      
      await sendOutboundMessage(toNumber, fromNumber, finalReply);
      console.log(`✉️ [Async Background] Answer delivered via Twilio REST SDK.`);
      
    } else {
      console.log(`⚠️ [Async Background] Pipeline missed. Using fallback.`);

      const fallbackReply = "Thank you for reaching out! I'll connect you with our team shortly. Could you please tell me more about what you're looking for?";

      conversation.messages.push({ 
        sender: "bot", 
        text: fallbackReply,
        timestamp: new Date()
      });
      await conversation.save();

      const savedBotMessage =
        conversation.messages[conversation.messages.length - 1];
          
      emitConversationMessage(
        io,
        activeSystemID,
        conversation,
        savedBotMessage
      );
      
      console.log("📡 Live fallback response emitted successfully");

      // CRITICAL FIX: Send FROM business TO customer
      try {
        const fromNumber = TWILIO_SANDBOX_NUMBER;
        const toNumber = customerPhone;
        
        console.log(`📤 Attempting outbound fallback message...`);
        console.log(`   From (Business): ${fromNumber}`);
        console.log(`   To (Customer): ${toNumber}`);
        
        await sendOutboundMessage(toNumber, fromNumber, fallbackReply);
        console.log("✅ Fallback message sent successfully!");
      } catch (twilioError) {
        console.error("❌ Failed to send fallback:", twilioError);
      }
    }

    // 3. Evaluate Customer Intent Profiling
    const isTerminalState = ["Converted", "Spam"].includes(customer.intent);
    const isLowSignal = isLowSignalMessage(messageText);
    const messagesSinceLastCheck =
      customer.totalMessages - customer.lastAnalysisCount;
    const meetsThrottleThreshold = messagesSinceLastCheck >= 3;
      
    if (!isTerminalState && !isLowSignal && meetsThrottleThreshold) {
      console.log(`🐢 [Intent Analysis] Triggering evaluation...`);
    
      const historyStr = conversation.messages
        .slice(-6)
        .map(
          (m) => `${m.sender === "user" ? "Customer" : "Bot"}: ${m.text}`
        )
        .join("\n");
      
      aiService
        .analyzeLeadIntent(historyStr)
        .then(async (analysis) => {
          if (analysis) {
            customer.intent = analysis.intent;
            customer.leadScore = analysis.leadScore;
            customer.lastAnalysisCount = customer.totalMessages;
          
            await customer.save();
          
            // Emit updated Customer data after MongoDB confirms the save.
            const customerPayload = {
              eventId: `customer:${customer._id}:${customer.updatedAt.getTime()}`,
              customerId: customer._id.toString(),
              expertSystemID: activeSystemID.toString(),
              customer: {
                _id: customer._id.toString(),
                phone: customer.phone,
                name: customer.name,
                intent: customer.intent,
                leadScore: customer.leadScore,
                totalMessages: customer.totalMessages,
                lastInteraction: customer.lastInteraction,
              },
            };
          
            emitToExpertSystem(
              io,
              activeSystemID,
              "customer_updated",
              customerPayload
            );
          
            console.log(
              `📊 [Intent Analysis] Updated: [${analysis.intent}] | Lead Score: ${analysis.leadScore}`
            );
            console.log("📡 Customer update emitted successfully");
          }
        })
        .catch((err) =>
          console.error("❌ [Intent Analysis Error]:", err.message)
        );
    } else {
      await customer.save();
    }

  } catch (backgroundWorkerError) {
    console.error("❌ Critical breakdown in background thread:", backgroundWorkerError);
    console.error(`   Error: ${backgroundWorkerError.message}`);
    console.error(`   Stack: ${backgroundWorkerError.stack}`);
  }
}

/**
 * Main Webhook Input Gateway Controller
 */
async function incomingMsgs(req, res) {
  try {
    const rawFrom = req.body.From || ""; 
    const rawTo = req.body.To || "";
    const messageText = (req.body.Body || "").trim(); 
    const cleanSenderPhone = rawFrom.replace('whatsapp:', '');
    let cleanBusinessPhone = rawTo.replace('whatsapp:', '');
    const whatsappName = req.body.ProfileName;

    console.log(`\n📥 ================= NEW INCOMING MESSAGE =================`);
    console.log(`📱 From (Customer): ${cleanSenderPhone}`);
    console.log(`📱 To (Business Raw): ${rawTo}`);
    console.log(`💬 Message: "${messageText}"`);

    // CRITICAL FIX: Determine the business number to use
    let businessSenderNumber = cleanBusinessPhone;
    
    // If the To is the sandbox number, use your actual business number
    if (cleanBusinessPhone === TWILIO_SANDBOX_NUMBER || 
        cleanBusinessPhone === "14155238886" || 
        cleanBusinessPhone === "+14155238886") {
      console.log(`🔄 Using sandbox, mapping to business number: ${BUSINESS_WHATSAPP_NUMBER}`);
      businessSenderNumber = BUSINESS_WHATSAPP_NUMBER;
    }

    // Find or create user
    let user = await User.findOne({ phoneNumber: businessSenderNumber });
    
    if (!user) {
      console.error(
        "❌ No registered account found for WhatsApp business number:",
        businessSenderNumber
      );
    
      return res
        .status(404)
        .type("text/xml")
        .send(
          `<?xml version="1.0" encoding="UTF-8"?><Response></Response>`
        );
    }

    if (!user.expertSystemID) {
      console.error("❌ User has no configured Expert System");
    
      return res
        .status(400)
        .type("text/xml")
        .send(
          `<?xml version="1.0" encoding="UTF-8"?><Response></Response>`
        );
    }

    const activeSystemID = user.expertSystemID;
    console.log(`✅ Found user: ${user.name || 'Business'} (ID: ${activeSystemID})`);

    // Find or create conversation
    let conversation = await Conversation.findOne({
      expertSystemID: activeSystemID,
      customerPhone: cleanSenderPhone,
    });

    const isNewConversation = !conversation;

    if (!conversation) {
      conversation = new Conversation({
        expertSystemID: activeSystemID,
        customerPhone: cleanSenderPhone,
        messages: [],
      });
    
      console.log("🆕 New conversation created");
    }

    conversation.messages.push({
      sender: "user",
      text: messageText,
      timestamp: new Date(),
    });

    // Save before emitting.
    await conversation.save();

    const savedMessage =
      conversation.messages[conversation.messages.length - 1];

    console.log(
      `💾 User message saved. Total messages: ${conversation.messages.length}`
    );

    // Emit only after MongoDB confirms the save.
    const io = req.app.get("io");

    emitConversationMessage(
      io,
      activeSystemID,
      conversation,
      savedMessage,
      isNewConversation
    );

    // Find or create customer
    let customer = await Customer.findOne({
      expertSystemID: activeSystemID,
      phone: cleanSenderPhone
    });

    const isNewCustomer = !customer;

    if (!customer) {
      const phoneDigits = cleanSenderPhone.replace(/[^0-9]/g, "");
      const avatarIndex = Number(phoneDigits) % 5;
    
      customer = new Customer({
        expertSystemID: activeSystemID,
        phone: cleanSenderPhone,
        name: whatsappName || "Anonymous Lead",
        avatarSeed: avatarIndex
      });
    
      console.log(`🆕 New customer created: ${customer.name}`);
    }

    customer.totalMessages += 1;
    customer.lastInteraction = new Date();

    await customer.save();

    const customerPayload = {
      eventId: `customer:${customer._id}:${customer.updatedAt.getTime()}`,
      customerId: customer._id.toString(),
      expertSystemID: activeSystemID.toString(),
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

    emitToExpertSystem(
      io,
      activeSystemID,
      isNewCustomer ? "customer_created" : "customer_updated",
      customerPayload
    );

    // PATHWAY A: Low-Signal Substring Filter Match
    if (isLowSignalMessage(messageText)) {
      console.log(`⚡ [Response Engine] Low-signal detected. Fast delivery.`);
      return await sendTwiMLReply(
        res,
        "Hey there! How can I help you with our business today?",
        conversation,
        io,
        activeSystemID
      );
    }

    // PATHWAY B & C: Offloaded to background pipeline engine
    console.log(`⏳ [Response Engine] Processing in background...`);

    // Send immediate empty response
    res.set('Content-Type', 'text/xml');
    res.send(`<?xml version="1.0" encoding="UTF-8"?><Response></Response>`);

    // CRITICAL FIX: Pass separate customer and business numbers
    processSlowResponseInBackground({
      messageText,
      activeSystemID,
      customerPhone: cleanSenderPhone,
      businessPhone: businessSenderNumber,
      conversation,
      customer,
      io,
    }).catch(err => {
      console.error("❌ Background process failed:", err);
    });

  } catch (error) {
    console.error("💥 Webhook error:", error);
    console.error(`   Message: ${error.message}`);
    res.set('Content-Type', 'text/xml');
    return res.send(`<?xml version="1.0" encoding="UTF-8"?><Response><Message>Hello! How can I help you?</Message></Response>`);
  }
}

module.exports = { incomingMsgs };