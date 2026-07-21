"use client";

import { toast } from "@heroui/react";

const DEFAULT_TIMEOUT = 3200;

export function notifySuccess(title: string, description?: string) {
  return toast.success(title, {
    description,
    timeout: DEFAULT_TIMEOUT,
  });
}

export function notifyError(title: string, description?: string) {
  return toast.danger(title, {
    description,
    timeout: 4200,
  });
}

export function notifyInfo(title: string, description?: string) {
  return toast.info(title, {
    description,
    timeout: DEFAULT_TIMEOUT,
  });
}

export function notifyWarning(title: string, description?: string) {
  return toast.warning(title, {
    description,
    timeout: DEFAULT_TIMEOUT,
  });
}
