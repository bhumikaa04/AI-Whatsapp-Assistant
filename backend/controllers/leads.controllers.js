
const Customer = require("../models/Customer");
const Conversation = require("../models/Conversation");

// GET /leads
// Returns Customer records belonging to the authenticated Expert System.
async function getAllCustomers(req, res) {
  try {
    const expertSystemID =
      req.user?.expertSystemID?._id ||
      req.user?.expertSystemID;

    if (!expertSystemID) {
      return res.status(400).json({
        success: false,
        message: "Expert System ID not found",
      });
    }

    const {
      search = "",
      intent = "",
      startDate,
      endDate,
      sort = "recent",
    } = req.query;

    const filter = { expertSystemID };

    if (intent) {
      filter.intent = intent;
    }

    if (startDate || endDate) {
      filter.lastInteraction = {};

      if (startDate) {
        const start = new Date(startDate);

        if (Number.isNaN(start.getTime())) {
          return res.status(400).json({
            success: false,
            message: "Invalid startDate",
          });
        }

        filter.lastInteraction.$gte = start;
      }

      if (endDate) {
        const end = new Date(endDate);

        if (Number.isNaN(end.getTime())) {
          return res.status(400).json({
            success: false,
            message: "Invalid endDate",
          });
        }

        end.setHours(23, 59, 59, 999);
        filter.lastInteraction.$lte = end;
      }
    }

    if (search.trim()) {
      const escapedSearch = search.trim().replace(
        /[.*+?^${}()|[\]\\]/g,
        "\\$&"
      );

      const regex = new RegExp(escapedSearch, "i");

      filter.$or = [
        { name: regex },
        { phone: regex },
      ];
    }

    const sortOption =
      sort === "oldest"
        ? { lastInteraction: 1 }
        : { lastInteraction: -1 };

    const customers = await Customer.find(filter)
      .sort(sortOption)
      .lean();

    const phones = customers.map((customer) => customer.phone);

    // Fetch conversations for these customers.
    // Latest conversation for each phone is selected below.
    const conversations = phones.length
      ? await Conversation.find({
          expertSystemID,
          customerPhone: { $in: phones },
        })
          .select("_id customerPhone messages updatedAt")
          .sort({ updatedAt: -1 })
          .lean()
      : [];

    const conversationMap = new Map();

    for (const conversation of conversations) {
      // Because conversations are sorted newest-first,
      // the first one encountered for each phone is the latest.
      if (!conversationMap.has(conversation.customerPhone)) {
        const firstMessage = conversation.messages?.find(
          (message) => message.sender === "user"
        );

        conversationMap.set(conversation.customerPhone, {
          conversationId: conversation._id,
          firstMessage: firstMessage?.text || "",
        });
      }
    }

    const result = customers.map((customer) => {
      const conversation = conversationMap.get(customer.phone);

      return {
        ...customer,
        conversationId: conversation?.conversationId || null,
        firstMessage: conversation?.firstMessage || "",
      };
    });

    return res.status(200).json({
      success: true,
      count: result.length,
      customers: result,
    });
  } catch (error) {
    console.error("❌ getAllCustomers error:", error);

    return res.status(500).json({
      success: false,
      message: "Failed to fetch customers",
    });
  }
}

module.exports = {
  getAllCustomers,
};
