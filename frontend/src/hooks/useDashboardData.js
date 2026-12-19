import { useEffect, useRef, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { io } from "socket.io-client";
import API from "../services/api";

import { auth as firebaseAuth } from "../firebase/config";

const SOCKET_SERVER_URL =
  import.meta.env.VITE_API_URL ||
  (import.meta.env.PROD
    ? "https://ai-whatsapp-assistant-1.onrender.com"
    : "http://localhost:3000");

export const dashboardKeys = {
  all: ["dashboard"],
  overview: (systemID) => ["dashboard", systemID]
};

export function useDashboardData(systemID) {
  const queryClient = useQueryClient();

  const [socketStatus, setSocketStatus] = useState("connecting");

  // Prevent duplicate processing of events during reconnects.
  const processedEvents = useRef(new Set());

  // 1. Fetch dashboard snapshot
  const {
    data,
    isLoading,
    isFetching,
    error,
    refetch
  } = useQuery({
    queryKey: dashboardKeys.overview(systemID),

    queryFn: async () => {
      const response = await API.get("/expert-system/me");
      return response.data;
    },

    enabled: !!systemID,

    // Background safety refresh
    refetchInterval: 60 * 1000,

    refetchOnWindowFocus: true
  });

  // 2. Socket connection and live updates
  useEffect(() => {
    if (!systemID) return;

    setSocketStatus("connecting");

    const socket = io(SOCKET_SERVER_URL, {
      transports: ["websocket", "polling"],
      reconnection: true,
      reconnectionAttempts: Infinity,
      reconnectionDelay: 1000,
      reconnectionDelayMax: 5000,
    
      // Socket.IO calls this again when reconnecting,
      // so it can obtain a fresh Firebase token.
      auth: (callback) => {
        const currentUser = firebaseAuth.currentUser;
      
        if (!currentUser) {
          callback({ token: "" });
          return;
        }
      
        currentUser
          .getIdToken()
          .then((token) => callback({ token }))
          .catch((error) => {
            console.error("Unable to get Firebase socket token:", error);
            callback({ token: "" });
          });
      },
    });

    const invalidateDashboard = () => {
      queryClient.invalidateQueries({
        queryKey: dashboardKeys.overview(systemID)
      });
    };

    const processEvent = (event) => {
      const eventId = event?.eventId || event?._id;

      if (eventId) {
        if (processedEvents.current.has(eventId)) return;

        processedEvents.current.add(eventId);

        // Keep the deduplication set bounded.
        if (processedEvents.current.size > 1000) {
          const oldest = processedEvents.current.values().next().value;
          processedEvents.current.delete(oldest);
        }
      }

      return true;
    };

    // Socket connected
    const handleConnect = () => {
      setSocketStatus("connected");
      console.log("🔌 Connecting to Socket.IO:", SOCKET_SERVER_URL);
      console.log("🔐 Firebase user available:", !!firebaseAuth.currentUser);
      // Reconcile local state with the database after reconnect.
      invalidateDashboard();
    };

    const handleDisconnect = () => {
      setSocketStatus("disconnected");
    };

    
    const handleConnectError = (error) => {
      console.error("❌ Socket connection error:", {
        message: error.message,
        description: error.description,
        context: error.context,
        data: error.data,
      });

      setSocketStatus("disconnected");
    };


    // 3. Incoming live message
    const handleNewMessage = (event) => {
      if (!processEvent(event)) return;

      const message = event.message || event;

      const activityItem = {
        text:
          message.text ||
          message.content ||
          `New message from ${message.sender || "Customer"}`,

        time: "Just now"
      };

      queryClient.setQueryData(
        dashboardKeys.overview(systemID),
        (previous) => {
          if (!previous?.success) return previous;

          const previousStats = previous.stats || {};

          return {
            ...previous,

            stats: {
              ...previousStats,

              messagesToday:
                (previousStats.messagesToday || 0) + 1,

              totalConversations: event.isNewConversation
                ? (previousStats.totalConversations || 0) + 1
                : previousStats.totalConversations || 0
            },

            activity: [
              activityItem,
              ...(previous.activity || [])
            ].slice(0, 10)
          };
        }
      );
    };

    // 4. New conversation
    const handleConversationCreated = (event) => {
      if (!processEvent(event)) return;

      invalidateDashboard();

      queryClient.invalidateQueries({
        queryKey: ["conversations", systemID]
      });
    };

    // 5. New lead
    const handleLeadCreated = (event) => {
      if (!processEvent(event)) return;

      invalidateDashboard();

      queryClient.invalidateQueries({
        queryKey: ["leads", systemID]
      });
    };

    // 6. Updated lead
    const handleLeadUpdated = (event) => {
      if (!processEvent(event)) return;

      queryClient.invalidateQueries({
        queryKey: ["leads", systemID]
      });

      if (event.leadId) {
        queryClient.invalidateQueries({
          queryKey: ["lead", systemID, event.leadId]
        });
      }

      invalidateDashboard();
    };

    // 7. Updated conversation
    const handleConversationUpdated = (event) => {
      if (!processEvent(event)) return;

      queryClient.invalidateQueries({
        queryKey: ["conversations", systemID]
      });

      if (event.conversationId) {
        queryClient.invalidateQueries({
          queryKey: [
            "conversation",
            systemID,
            event.conversationId
          ]
        });
      }
    };

    // Register listeners
    socket.on("connect", handleConnect);
    socket.on("disconnect", handleDisconnect);
    socket.on("connect_error", handleConnectError);

    socket.on("new_live_message", handleNewMessage);
    socket.on("conversation_created", handleConversationCreated);
    socket.on("conversation_updated", handleConversationUpdated);
    socket.on("lead_created", handleLeadCreated);
    socket.on("lead_updated", handleLeadUpdated);

    return () => {
      socket.off("connect", handleConnect);
      socket.off("disconnect", handleDisconnect);
      socket.off("connect_error", handleConnectError);

      socket.off("new_live_message", handleNewMessage);
      socket.off("conversation_created", handleConversationCreated);
      socket.off("conversation_updated", handleConversationUpdated);
      socket.off("lead_created", handleLeadCreated);
      socket.off("lead_updated", handleLeadUpdated);

      socket.disconnect();

      setSocketStatus("disconnected");
    };

  }, [systemID, queryClient]);

  return {
    data,
    isLoading,
    isFetching,
    error,
    refetch,
    socketStatus
  };
}
