"use client";
import { useEffect } from "react";
import { App } from "@capacitor/app";
import { Capacitor } from "@capacitor/core";
import { useRouter } from "./navigation";
import { installTransport } from "./transport";
import { toNativeHref } from "./routes.mjs";
import NativePushRuntime from "@/app/components/NativePushRuntime";
import {
  isTauriDesktop,
  openExternalUrl,
  subscribeDesktopNotificationClicks,
} from "@/app/lib/tauriDesktop";
import { stopVendorOrderAlarm, unlockDesktopAlarmAudio } from "@/app/lib/nativeVendorAlarm";

if (typeof window !== "undefined") installTransport();

export default function NativeRuntime({ children }) {
  const router = useRouter();

  useEffect(() => {
    let disposed = false;
    const handles = [];
    let unsubDesktopClicks = null;

    const navigate = async (href) => {
      const mapped = toNativeHref(href);
      if (typeof mapped === "string" && mapped.startsWith("/") && !mapped.startsWith("//")) {
        router.push(mapped);
      } else if (mapped) {
        try {
          const parsed = new URL(mapped);
          if (parsed.protocol === "https:" || parsed.protocol === "http:") {
            await openExternalUrl(parsed.href);
          }
        } catch {}
      }
    };

    window.__melachowVendorNavigate = navigate;

    if (Capacitor.isNativePlatform()) {
      App.addListener("backButton", ({ canGoBack }) => {
        if (canGoBack) history.back();
        else if (location.pathname !== "/vendors/dashboard/") router.replace("/vendors/dashboard/");
        else App.minimizeApp();
      }).then((h) => (disposed ? h.remove() : handles.push(h)));
    }

    const onFirstInteraction = () => unlockDesktopAlarmAudio();
    if (isTauriDesktop()) {
      window.addEventListener("pointerdown", onFirstInteraction, { once: true, passive: true });
      window.addEventListener("keydown", onFirstInteraction, { once: true, passive: true });
      subscribeDesktopNotificationClicks((route) => {
        void stopVendorOrderAlarm();
        void navigate(route);
      }).then((cleanup) => {
        if (disposed) cleanup();
        else unsubDesktopClicks = cleanup;
      });
    }

    return () => {
      disposed = true;
      handles.forEach((h) => h.remove());
      unsubDesktopClicks?.();
      window.removeEventListener("pointerdown", onFirstInteraction);
      window.removeEventListener("keydown", onFirstInteraction);
      delete window.__melachowVendorNavigate;
    };
  }, [router]);

  return (
    <>
      <NativePushRuntime role="vendor" />
      {children}
    </>
  );
}
