import { useQuery } from "@tanstack/react-query";
import { api } from "@/api/client";

export type Registration = "pending" | "unavailable" | "closed" | "open";

export function useRegistrationStatus(enabled = true): Registration {
  const status = useQuery({
    queryKey: ["registration-status"],
    enabled,
    retry: false,
    staleTime: 0,
    queryFn: async ({ signal }) => {
      const { data, error } = await api.GET("/auth/registration-status", { signal });
      if (error || typeof data?.registration_open !== "boolean") return "unavailable";
      return data.registration_open ? "open" : "closed";
    },
  });
  // A cached open response must not enable signup while the new check is in flight.
  if (!enabled || status.isFetching) return "pending";
  if (!status.isSuccess || status.isPaused) return "unavailable";
  return status.data;
}
