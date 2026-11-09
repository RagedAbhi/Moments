"use client";

import { usePathname, useRouter } from "next/navigation";
import { useEffect } from "react";
import { useToast } from "@/components/ui/toast";

/**
 * Shows a short message once, then takes the flag out of the address (spec 0006: `?shared=1`,
 * `?deleted=1`). The server page decides whether to render it.
 */
export function UrlToast({ message }: { message: string }) {
  const { show } = useToast();
  const router = useRouter();
  const pathname = usePathname();

  useEffect(() => {
    show({ message, tone: "success", id: "url-toast" });
    router.replace(pathname, { scroll: false });
  }, [message, pathname, router, show]);

  return null;
}
