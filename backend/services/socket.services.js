const admin = require("../config/firebaseAdmin");
const User = require("../models/User");


//returns the expert system ID 
const getExpertSystemRoom = (expertSystemID) => {
  if (!expertSystemID) {
    throw new Error("Expert System ID is required");
  }

  return `expert-system:${expertSystemID.toString()}`;
};

// Authenticate every Socket.IO connection using Firebase.
const configureSocketAuth = (io) => {
  io.use(async (socket, next) => {
    try {

      console.log("🔐 Socket authentication request:", socket.id);
      const token = socket.handshake.auth?.token;
      console.log("🔑 Socket token received:", !!token);
      

      if (!token) {
        const error = new Error("Authentication required");
        error.data = { code: "AUTH_REQUIRED" };
        return next(error);
      }

      // Verify the Firebase ID token and its revocation status.
      const decodedToken = await admin
        .auth()
        .verifyIdToken(token, true);

      // Always identify the MongoDB user using the verified Firebase UID.
      const dbUser = await User.findOne({
        firebaseUid: decodedToken.uid,
      })
        .select("_id firebaseUid expertSystemID")
        .lean();

      if (!dbUser) {
        const error = new Error("User account not found");
        error.data = { code: "USER_NOT_FOUND" };
        return next(error);
      }

      console.log("👤 MongoDB user found:", !!dbUser);
      console.log("🏢 Expert System found:", !!dbUser?.expertSystemID);

      if (!dbUser.expertSystemID) {
        const error = new Error("Expert System not configured");
        error.data = { code: "EXPERT_SYSTEM_NOT_FOUND" };
        return next(error);
      }

      // Store trusted identity information on the socket.
      // Never take these values from client-supplied room names.
      socket.data.firebaseUid = decodedToken.uid;
      socket.data.userId = dbUser._id.toString();
      socket.data.expertSystemID = dbUser.expertSystemID.toString();

      socket.data.expertSystemRoom = getExpertSystemRoom(
        dbUser.expertSystemID
      );

      next();
    } catch (error) {
      console.error("Socket authentication failed:", error.message);

      const authError = new Error("Socket authentication failed");
      authError.data = { code: "AUTH_FAILED" };

      next(authError);
    }
  });

  io.on("connection", async (socket) => {
    try {
      // The room is derived exclusively from the authenticated database user.
      await socket.join(socket.data.expertSystemRoom);

      console.log(
        `Socket connected: ${socket.id} | Expert System: ${socket.data.expertSystemID}`
      );
    } catch (error) {
      console.error("Failed to join Expert System room:", error);
      socket.disconnect(true);
    }

    socket.on("disconnect", (reason) => {
      console.log(`Socket disconnected: ${socket.id} | ${reason}`);
    });
  });
};

// Use this helper later when publishing WhatsApp and dashboard events.
const emitToExpertSystem = (
  io,
  expertSystemID,
  eventName,
  payload
) => {
  if (!io || !expertSystemID || !eventName) {
    console.error("Invalid arguments for emitToExpertSystem");
    return;
  }

  const room = getExpertSystemRoom(expertSystemID);

  io.to(room).emit(eventName, payload);
};

module.exports = {
  configureSocketAuth,
  getExpertSystemRoom,
  emitToExpertSystem,
};