"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import { ConnectWalletButton } from "./ConnectWalletButton";
import { FaucetModal } from "./FaucetModal";
import { NetworkBadge } from "./NetworkBadge";

const NAV_ITEMS = [
  { href: "/developer", label: "1. Chủ dự án" },
  { href: "/verifier", label: "2. Thẩm tra VVB" },
  { href: "/", label: "3. Sàn giao dịch" },
  { href: "/retire", label: "4. Tiêu hủy ESG" },
] as const;

export function AppHeader() {
  const pathname = usePathname();
  const navRef = useRef<HTMLElement | null>(null);
  const linkRefs = useRef<Record<string, HTMLAnchorElement | null>>({});
  const [indicator, setIndicator] = useState({ left: 0, width: 0, ready: false });

  const updateIndicator = useCallback(() => {
    const activeEl = linkRefs.current[pathname];
    const trackEl = navRef.current;
    if (!activeEl || !trackEl) {
      setIndicator((prev) => (prev.ready ? { ...prev, ready: false } : prev));
      return;
    }

    setIndicator({
      left: activeEl.offsetLeft,
      width: activeEl.offsetWidth,
      ready: true,
    });
  }, [pathname]);

  useEffect(() => {
    updateIndicator();
    const trackEl = navRef.current;
    if (!trackEl || typeof ResizeObserver === "undefined") return;

    const observer = new ResizeObserver(() => {
      updateIndicator();
    });
    observer.observe(trackEl);
    window.addEventListener("resize", updateIndicator);

    return () => {
      observer.disconnect();
      window.removeEventListener("resize", updateIndicator);
    };
  }, [updateIndicator]);

  return (
    <header className="no-print sticky top-0 z-40 bg-gray-900/90 backdrop-blur-md border-b border-gray-800/90 shadow-lg shadow-black/25">
      <div className="w-full px-3 sm:px-5 py-2 flex flex-wrap min-[1140px]:flex-nowrap items-center gap-2.5 sm:gap-3">
        <Link
          href="/"
          className="order-1 flex items-center gap-2 hover:opacity-90 transition-opacity shrink-0"
        >
          <span className="text-xl sm:text-2xl leading-none">🌱</span>
          <div>
            <span className="block text-sm sm:text-base font-bold text-white leading-tight tracking-tight">
              CarbonChain
            </span>
            <span className="block min-[1140px]:hidden text-[10px] text-gray-400 leading-tight">
              ĐH Điện Lực
            </span>
          </div>
        </Link>

        <span
          aria-hidden="true"
          className="hidden min-[1140px]:block min-[1140px]:order-2 h-5 w-px bg-gray-700/80 shrink-0"
        />

        <nav
          aria-label="Điều hướng cổng DApp"
          className="order-4 min-[1140px]:order-3 overflow-x-auto max-w-full w-full min-[1140px]:w-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
        >
          <div
            ref={(el) => {
              navRef.current = el;
            }}
            className="relative inline-flex items-center gap-1 rounded-xl bg-gray-800/80 p-1 border border-gray-700/80 min-w-max"
          >
            <span
              aria-hidden="true"
              className="pointer-events-none absolute top-1 bottom-1 left-0 rounded-lg bg-gradient-to-r from-carbon-600 to-emerald-500 shadow-[0_0_16px_rgba(34,197,94,0.35)] ring-1 ring-emerald-400/50 transition-[transform,width,opacity] duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] motion-reduce:transition-none"
              style={{
                width: `${indicator.width}px`,
                transform: `translateX(${indicator.left}px)`,
                opacity: indicator.ready ? 1 : 0,
              }}
            />

            {NAV_ITEMS.map((item) => {
              const active = pathname === item.href;
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  ref={(el) => {
                    linkRefs.current[item.href] = el;
                  }}
                  aria-current={active ? "page" : undefined}
                  className={`relative z-10 px-2.5 sm:px-3 py-1.5 rounded-lg text-xs font-semibold whitespace-nowrap shrink-0 transition-all duration-200 active:scale-[0.97] ${
                    active
                      ? indicator.ready
                        ? "text-white"
                        : "bg-carbon-600 text-white shadow-sm"
                      : "text-gray-300 hover:text-white hover:bg-gray-700/40"
                  }`}
                >
                  {item.label}
                </Link>
              );
            })}
          </div>
        </nav>

        <div className="order-2 min-[1140px]:order-4 ml-auto flex flex-wrap max-w-full items-center justify-end gap-2 shrink-0">
          <NetworkBadge />
          <FaucetModal />
          <ConnectWalletButton />
        </div>
      </div>
    </header>
  );
}
