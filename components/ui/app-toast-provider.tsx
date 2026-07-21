"use client";

import { Toast } from "@heroui/react";

/** Mount once in the root layout so `toast.*` works app-wide. */
export function AppToastProvider() {
  return <Toast.Provider placement="top end" maxVisibleToasts={4} width={360} />;
}
