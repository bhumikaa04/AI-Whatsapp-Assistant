
import { useState } from "react";
import { Link } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import {
  Search,
  Filter,
  Calendar,
  MoreVertical,
  User,
  Phone,
  Clock,
  MessageSquare,
  TrendingUp,
} from "lucide-react";

import API from "../../services/api";

const intentOptions = [
  { value: "", label: "All Intents" },
  { value: "New Lead", label: "New Lead" },
  { value: "Interested", label: "Interested" },
  { value: "Product Inquiry", label: "Product Inquiry" },
  { value: "Support Request", label: "Support Request" },
  { value: "Complaint", label: "Complaint" },
  { value: "Converted", label: "Converted" },
  { value: "Cold Lead", label: "Cold Lead" },
  { value: "Spam", label: "Spam" },
];

const intentColors = {
  "New Lead": "bg-blue-100 text-blue-800",
  Interested: "bg-green-100 text-green-800",
  "Product Inquiry": "bg-indigo-100 text-indigo-800",
  "Support Request": "bg-yellow-100 text-yellow-800",
  Complaint: "bg-red-100 text-red-800",
  Converted: "bg-purple-100 text-purple-800",
  "Cold Lead": "bg-gray-100 text-gray-800",
  Spam: "bg-orange-100 text-orange-800",
};

export default function Leads() {
  const [filters, setFilters] = useState({
    intent: "",
    startDate: "",
    endDate: "",
    search: "",
    sort: "recent",
  });

  const [showFilters, setShowFilters] = useState(false);

  // Fetch Customer records through the existing /leads endpoint.
  const {
    data: customers = [],
    isLoading,
    isFetching,
    error,
    refetch,
  } = useQuery({
    queryKey: ["customers", filters],

    queryFn: async () => {
      const params = new URLSearchParams();

      if (filters.intent) {
        params.append("intent", filters.intent);
      }

      if (filters.startDate) {
        params.append("startDate", filters.startDate);
      }

      if (filters.endDate) {
        params.append("endDate", filters.endDate);
      }

      if (filters.search.trim()) {
        params.append("search", filters.search.trim());
      }

      if (filters.sort) {
        params.append("sort", filters.sort);
      }

      const response = await API.get(
        `/leads?${params.toString()}`
      );

      return response.data.customers || [];
    },

    staleTime: 30 * 1000,
    refetchOnWindowFocus: true,
  });

  const handleFilterChange = (key, value) => {
    setFilters((previous) => ({
      ...previous,
      [key]: value,
    }));
  };

  const formatDate = (date) => {
    if (!date) return "No activity";

    const parsedDate = new Date(date);

    if (Number.isNaN(parsedDate.getTime())) {
      return "Unknown";
    }

    return parsedDate.toLocaleDateString("en-US", {
      month: "short",
      day: "numeric",
      hour: "2-digit",
      minute: "2-digit",
    });
  };

  const getIntentBadge = (intent) => {
    return (
      <span
        className={`px-2 py-1 rounded-full text-xs font-medium ${
          intentColors[intent] || "bg-gray-100 text-gray-800"
        }`}
      >
        {intent || "Unclassified"}
      </span>
    );
  };

  const clearFilters = () => {
    setFilters({
      intent: "",
      startDate: "",
      endDate: "",
      search: "",
      sort: "recent",
    });
  };

  const activeFilterCount = [
    filters.intent,
    filters.startDate,
    filters.endDate,
  ].filter(Boolean).length;

  const totalCustomers = customers.length;

  const interestedCustomers = customers.filter(
    (customer) =>
      customer.intent === "Interested" ||
      customer.intent === "Product Inquiry"
  ).length;

  const convertedCustomers = customers.filter(
    (customer) => customer.intent === "Converted"
  ).length;

  const totalMessages = customers.reduce(
    (total, customer) =>
      total + (customer.totalMessages || 0),
    0
  );

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:justify-between sm:items-center gap-3">
        <div>
          <h1 className="text-2xl font-semibold text-gray-900">
            Leads CRM
          </h1>

          <p className="text-gray-500">
            Manage and track your WhatsApp customers
          </p>
        </div>

        <button
          onClick={() => refetch()}
          disabled={isFetching}
          className="px-4 py-2 bg-indigo-600 text-white rounded-lg hover:bg-indigo-700 disabled:opacity-60"
        >
          {isFetching ? "Refreshing..." : "Refresh Leads"}
        </button>
      </div>

      {/* Search and Filters */}
      <div className="bg-white rounded-xl shadow-sm p-4">
        <div className="flex flex-col md:flex-row md:items-center gap-4">
          <div className="flex-1 relative">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-5 h-5 text-gray-400" />

            <input
              type="text"
              placeholder="Search by customer name or phone..."
              value={filters.search}
              onChange={(event) =>
                handleFilterChange("search", event.target.value)
              }
              className="w-full pl-10 pr-4 py-2 border rounded-lg focus:ring-2 focus:ring-indigo-500"
            />
          </div>

          <button
            onClick={() => setShowFilters((previous) => !previous)}
            className="flex items-center gap-2 px-4 py-2 border rounded-lg hover:bg-gray-50"
          >
            <Filter className="w-4 h-4" />
            Filters

            {activeFilterCount > 0 && (
              <span className="bg-indigo-600 text-white text-xs rounded-full w-5 h-5 flex items-center justify-center">
                {activeFilterCount}
              </span>
            )}
          </button>
        </div>

        {showFilters && (
          <div className="mt-4 pt-4 border-t grid grid-cols-1 md:grid-cols-3 gap-4">
            {/* Intent Filter */}
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-2">
                Customer Intent
              </label>

              <select
                value={filters.intent}
                onChange={(event) =>
                  handleFilterChange("intent", event.target.value)
                }
                className="w-full border rounded-lg px-3 py-2"
              >
                {intentOptions.map((option) => (
                  <option key={option.value} value={option.value}>
                    {option.label}
                  </option>
                ))}
              </select>
            </div>

            {/* Date Range */}
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-2">
                <Calendar className="inline w-4 h-4 mr-1" />
                Date Range
              </label>

              <div className="flex gap-2">
                <input
                  type="date"
                  value={filters.startDate}
                  onChange={(event) =>
                    handleFilterChange("startDate", event.target.value)
                  }
                  className="min-w-0 flex-1 border rounded-lg px-2 py-2"
                />

                <input
                  type="date"
                  value={filters.endDate}
                  onChange={(event) =>
                    handleFilterChange("endDate", event.target.value)
                  }
                  className="min-w-0 flex-1 border rounded-lg px-2 py-2"
                />
              </div>
            </div>

            {/* Sorting */}
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-2">
                Sort By
              </label>

              <select
                value={filters.sort}
                onChange={(event) =>
                  handleFilterChange("sort", event.target.value)
                }
                className="w-full border rounded-lg px-3 py-2"
              >
                <option value="recent">Most Recent</option>
                <option value="oldest">Oldest First</option>
              </select>
            </div>

            <div className="md:col-span-3">
              <button
                onClick={clearFilters}
                className="text-sm text-indigo-600 hover:text-indigo-800"
              >
                Clear filters
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Stats Summary */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-4">
        <div className="bg-white rounded-xl shadow-sm p-4">
          <div className="text-2xl font-bold text-gray-900">
            {totalCustomers}
          </div>
          <div className="text-gray-500 text-sm">
            Total Customers
          </div>
        </div>

        <div className="bg-white rounded-xl shadow-sm p-4">
          <div className="text-2xl font-bold text-green-600">
            {interestedCustomers}
          </div>
          <div className="text-gray-500 text-sm">
            Interested / Product Inquiry
          </div>
        </div>

        <div className="bg-white rounded-xl shadow-sm p-4">
          <div className="text-2xl font-bold text-purple-600">
            {convertedCustomers}
          </div>
          <div className="text-gray-500 text-sm">
            Converted Customers
          </div>
        </div>

        {/* <div className="bg-white rounded-xl shadow-sm p-4">
          <div className="text-2xl font-bold text-indigo-600">
            {totalMessages}
          </div>
          <div className="text-gray-500 text-sm">
            Total Messages
          </div>
        </div> */}
      </div>

      {/* Customers Table */}
      <div className="bg-white rounded-xl shadow-sm overflow-hidden">
        <div className="overflow-x-auto">
          <table className="min-w-full divide-y divide-gray-200">
            <thead className="bg-gray-50">
              <tr>
                <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">
                  Customer
                </th>

                <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">
                  First Message
                </th>

                <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">
                  Last Active
                </th>

                <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">
                  Intent
                </th>

                <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">
                  Engagement
                </th>

                <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">
                  Actions
                </th>
              </tr>
            </thead>

            <tbody className="bg-white divide-y divide-gray-200">
              {isLoading ? (
                <tr>
                  <td colSpan="6" className="px-6 py-8 text-center">
                    <div className="flex justify-center">
                      <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-indigo-600" />
                    </div>
                  </td>
                </tr>
              ) : error ? (
                <tr>
                  <td
                    colSpan="6"
                    className="px-6 py-8 text-center text-red-500"
                  >
                    Failed to load customers. Please try again.
                    <button
                      onClick={() => refetch()}
                      className="block mx-auto mt-2 text-indigo-600 hover:underline"
                    >
                      Retry
                    </button>
                  </td>
                </tr>
              ) : customers.length === 0 ? (
                <tr>
                  <td
                    colSpan="6"
                    className="px-6 py-8 text-center text-gray-500"
                  >
                    No customers found. Adjust your filters or check back later.
                  </td>
                </tr>
              ) : (
                customers.map((customer) => (
                  <tr
                    key={customer._id}
                    className="hover:bg-gray-50"
                  >
                    {/* Customer */}
                    <td className="px-6 py-4 whitespace-nowrap">
                      <div className="flex items-center">
                        <div className="flex-shrink-0 h-10 w-10 bg-indigo-100 rounded-full flex items-center justify-center">
                          <User className="h-5 w-5 text-indigo-600" />
                        </div>

                        <div className="ml-4">
                          <div className="text-sm font-medium text-gray-900">
                            {customer.name || "Unknown"}
                          </div>

                          <div className="text-sm text-gray-500 flex items-center">
                            <Phone className="w-3 h-3 mr-1" />
                            {customer.phone}
                          </div>
                        </div>
                      </div>
                    </td>

                    {/* First Message */}
                    <td className="px-6 py-4">
                      <div
                        className="text-sm text-gray-900 max-w-xs truncate"
                        title={customer.firstMessage || ""}
                      >
                        {customer.firstMessage || "No message available"}
                      </div>
                    </td>

                    {/* Last Active */}
                    <td className="px-6 py-4 whitespace-nowrap">
                      <div className="text-sm text-gray-900 flex items-center">
                        <Clock className="w-3 h-3 mr-1" />
                        {formatDate(customer.lastInteraction)}
                      </div>
                    </td>

                    {/* Intent */}
                    <td className="px-6 py-4 whitespace-nowrap">
                      {getIntentBadge(customer.intent)}
                    </td>

                    {/* Engagement */}
                    <td className="px-6 py-4 whitespace-nowrap">
                      <div className="text-sm text-gray-900 flex items-center gap-1">
                        <MessageSquare className="w-4 h-4 text-gray-400" />
                        {customer.totalMessages || 0} messages
                      </div>

                      <div className="text-xs text-gray-500 flex items-center gap-1 mt-1">
                        <TrendingUp className="w-3 h-3" />
                        Score: {customer.leadScore ?? 0}/100
                      </div>
                    </td>

                    {/* Actions */}
                    <td className="px-6 py-4 whitespace-nowrap text-sm font-medium">
                      {customer.conversationId ? (
                        <Link
                          to={`/dashboard/conversations/${customer.conversationId}`}
                          className="text-indigo-600 hover:text-indigo-900 mr-4"
                        >
                          View Chat
                        </Link>
                      ) : (
                        <span className="text-gray-400 mr-4">
                          No Chat
                        </span>
                      )}

                      {/* <button
                        type="button"
                        title="More options"
                        className="text-gray-400 hover:text-gray-600"
                      >
                        <MoreVertical className="w-5 h-5" />
                      </button> */}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
