import {
  MessageSquare,
  Users,
  Mail,
  Brain,
  AlertCircle,
  Activity,
  Settings,
  HelpCircle,
  Phone,
  Wifi,
  UserPlus,
  Bot,
} from "lucide-react";

import { useAuth } from "../../context/AuthContext";
import { useDashboardData } from "../../hooks/useDashboardData";

export default function Overview() {
  const { user } = useAuth();
  const systemID = user?.expertSystemID || user?._id;

  const {
    data,
    isLoading,
    isFetching,
    error,
    refetch,
    socketStatus,
  } = useDashboardData(systemID);

  // Initial loading state
  if (isLoading) {
    return (
      <div className="flex items-center justify-center min-h-[400px]">
        <div className="text-center">
          <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-indigo-600 mx-auto" />
          <p className="mt-4 text-gray-500 font-medium">
            Loading dashboard data...
          </p>
        </div>
      </div>
    );
  }

  // Error state
  if (error || !data?.success) {
    return (
      <div className="bg-red-50 border border-red-200 rounded-lg p-6 text-center m-6">
        <AlertCircle className="h-12 w-12 text-red-500 mx-auto mb-4" />

        <h3 className="text-lg font-medium text-red-800 mb-2">
          Unable to load dashboard
        </h3>

        <p className="text-red-600 mb-4">
          {error?.message || data?.message || "Something went wrong"}
        </p>

        <button
          onClick={() => refetch()}
          disabled={isFetching}
          className="px-4 py-2 bg-red-600 text-white rounded-lg hover:bg-red-700 disabled:opacity-50"
        >
          {isFetching ? "Retrying..." : "Try Again"}
        </button>
      </div>
    );
  }

  const {
    system = {},
    stats = {},
    activity = [],
  } = data;

  const kpiCards = [
    {
      title: "Total Conversations",
      value: stats.totalConversations || 0,
      icon: MessageSquare,
      color: "bg-blue-50",
      textColor: "text-blue-700",
      iconColor: "text-blue-600",
    },
    {
      title: "Total Leads",
      value: stats.totalLeads || 0,
      icon: UserPlus,
      color: "bg-green-50",
      textColor: "text-green-700",
      iconColor: "text-green-600",
    },
    {
      title: "Messages Today",
      value: stats.messagesToday || 0,
      icon: Mail,
      color: "bg-purple-50",
      textColor: "text-purple-700",
      iconColor: "text-purple-600",
    },
    {
      title: "FAQ Hit Rate",
      value: `${stats.faqHitRate ?? 0}%`,
      icon: Brain,
      color: "bg-amber-50",
      textColor: "text-amber-700",
      iconColor: "text-amber-600",
    },
    {
      title: "GPT Fallbacks",
      value: stats.gptFallbacks || 0,
      icon: AlertCircle,
      color: "bg-red-50",
      textColor: "text-red-700",
      iconColor: "text-red-600",
    },
    {
      title: "Active Users (24h)",
      value: stats.activeUsers24h || 0,
      icon: Activity,
      color: "bg-emerald-50",
      textColor: "text-emerald-700",
      iconColor: "text-emerald-600",
    },
  ];

  const systemStatus = [
    {
      title: "Bot Status",
      value: "Not Verified",
      icon: Bot,
      status: "warning",
    },
    {
      title: "Fallback Mode",
      value: (system?.fallbackType || "gpt").toUpperCase(),
      icon: HelpCircle,
      status: system?.fallbackType === "gpt" ? "warning" : "info",
    },
    {
      title: "WhatsApp",
      value: "Status Unavailable",
      icon: Wifi,
      status: "info",
    },
    {
      title: "Owner Phone",
      value: system?.ownerPhone || "N/A",
      icon: Phone,
      status: "info",
    },
  ];

  const quickActions = [
    { label: "Manage FAQs", href: "/dashboard/faqs", icon: HelpCircle },
    { label: "View Leads", href: "/dashboard/leads", icon: Users },
    {
      label: "Conversations",
      href: "/dashboard/conversations",
      icon: MessageSquare,
    },
    { label: "Bot Settings", href: "/dashboard/settings", icon: Settings },
  ];

  const statusColors = {
    success: "text-green-600 bg-green-100",
    warning: "text-amber-600 bg-amber-100",
    info: "text-blue-600 bg-blue-100",
    error: "text-red-600 bg-red-100",
  };

  const isSocketConnected = socketStatus === "connected";

  return (
    <div className="space-y-8 p-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-3xl font-bold text-gray-900">
            Welcome back,{" "}
            <span className="text-indigo-600">
              {system?.name || "Expert"}
            </span>
          </h1>

          <p className="text-gray-500 mt-2">
            Here's a quick overview of your WhatsApp assistant
          </p>
        </div>

        {/* Live Socket Indicator */}
        <div
          className={`flex items-center space-x-2 border px-3 py-1.5 rounded-full text-sm font-medium w-fit ${
            isSocketConnected
              ? "bg-emerald-50 border-emerald-200 text-emerald-700"
              : "bg-amber-50 border-amber-200 text-amber-700"
          }`}
        >
          <span
            className={`h-2.5 w-2.5 rounded-full ${
              isSocketConnected
                ? "bg-emerald-500 animate-pulse"
                : "bg-amber-500"
            }`}
          />

          <span>
            {isSocketConnected
              ? "Live Stream Connected"
              : socketStatus === "connecting"
              ? "Connecting to Live Stream..."
              : "Live Stream Disconnected"}
          </span>
        </div>
      </div>

      {/* KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6 gap-4">
        {kpiCards.map((card) => {
          const Icon = card.icon;

          return (
            <div
              key={card.title}
              className={`${card.color} rounded-xl p-5 shadow-sm border border-gray-100 transition-all hover:shadow-md`}
            >
              <div className="flex items-center justify-between">
                <div>
                  <p className={`text-sm font-medium ${card.textColor}`}>
                    {card.title}
                  </p>

                  <p className={`text-2xl font-bold ${card.textColor} mt-2`}>
                    {card.value}
                  </p>
                </div>

                <div className={`${card.iconColor} p-3 rounded-lg bg-white/60`}>
                  <Icon className="h-6 w-6" />
                </div>
              </div>
            </div>
          );
        })}
      </div>

      {/* System Status */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
        {systemStatus.map((item) => {
          const Icon = item.icon;
          const statusColor = statusColors[item.status];

          return (
            <div
              key={item.title}
              className="bg-white rounded-xl p-5 shadow-sm border border-gray-100"
            >
              <div className="flex items-center space-x-3">
                <div className={`p-3 rounded-lg ${statusColor}`}>
                  <Icon className="h-5 w-5" />
                </div>

                <div>
                  <p className="text-sm text-gray-500">{item.title}</p>
                  <p className="font-semibold text-gray-900 mt-1">
                    {item.value}
                  </p>
                </div>
              </div>
            </div>
          );
        })}
      </div>

      {/* Recent Activity */}
      <div className="bg-white rounded-xl p-6 shadow-sm border border-gray-100">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-6">
          <h2 className="text-lg font-semibold text-gray-900 flex items-center">
            <Activity className="h-5 w-5 mr-2 text-indigo-500" />
            Recent Activity (Real-Time)
          </h2>

          <span className="text-sm text-gray-500 flex items-center gap-1.5">
            <span
              className={`h-2 w-2 rounded-full ${
                isSocketConnected
                  ? "bg-emerald-500 animate-pulse"
                  : "bg-gray-400"
              }`}
            />
            {isSocketConnected ? "Auto-updating" : "Waiting for connection"}
          </span>
        </div>

        {activity.length > 0 ? (
          <div className="space-y-3">
            {activity.map((item, index) => (
              <div
                key={item._id || item.id || `${item.text}-${item.time}-${index}`}
                className="flex items-center justify-between gap-3 p-3 hover:bg-gray-50 rounded-lg transition border border-transparent hover:border-gray-100"
              >
                <div className="flex items-center space-x-3 min-w-0">
                  <div className="h-2 w-2 rounded-full bg-indigo-500 shrink-0" />

                  <span className="text-gray-700 font-medium text-sm">
                    {item.text}
                  </span>
                </div>

                <span className="text-xs text-gray-400 font-medium bg-gray-100 px-2 py-1 rounded whitespace-nowrap">
                  {item.time}
                </span>
              </div>
            ))}
          </div>
        ) : (
          <div className="text-center py-8">
            <MessageSquare className="h-12 w-12 text-gray-300 mx-auto mb-3" />

            <p className="text-gray-500">No recent activity</p>

            <p className="text-sm text-gray-400 mt-1">
              Activity will appear here when your WhatsApp bot interacts with
              customers.
            </p>
          </div>
        )}
      </div>

      {/* Quick Actions */}
      <div>
        <h2 className="text-lg font-semibold text-gray-900 mb-4">
          Quick Actions
        </h2>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          {quickActions.map((action) => {
            const Icon = action.icon;

            return (
              <a
                key={action.label}
                href={action.href}
                className="group bg-white rounded-xl p-5 shadow-sm border border-gray-100 hover:border-indigo-300 hover:shadow-md transition-all duration-200"
              >
                <div className="flex items-center space-x-3">
                  <div className="p-3 rounded-lg bg-indigo-50 group-hover:bg-indigo-100 transition">
                    <Icon className="h-5 w-5 text-indigo-600" />
                  </div>

                  <span className="font-medium text-gray-900 group-hover:text-indigo-600 transition">
                    {action.label}
                  </span>
                </div>
              </a>
            );
          })}
        </div>
      </div>

      {/* Dashboard Footer */}
      <div className="pt-6 border-t border-gray-200">
        <p className="text-sm text-gray-500 text-center">
          Last refreshed:{" "}
          {data?.timestamp
            ? new Date(data.timestamp).toLocaleTimeString([], {
                hour: "2-digit",
                minute: "2-digit",
                second: "2-digit",
              })
            : "Not available"}

          {" • "}

          <button
            onClick={() => refetch()}
            disabled={isFetching}
            className="text-indigo-600 hover:text-indigo-800 font-medium underline underline-offset-2 disabled:opacity-50 disabled:cursor-not-allowed"
          >
            {isFetching ? "Refreshing..." : "Force Refresh Data"}
          </button>
        </p>
      </div>
    </div>
  );
}
