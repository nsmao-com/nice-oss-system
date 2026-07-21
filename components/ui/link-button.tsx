"use client";

import { buttonVariants, type ButtonVariants } from "@heroui/styles";
import Link from "next/link";
import type { ComponentProps, ReactNode } from "react";

import { cn } from "@/lib/utils";

type LinkButtonProps = Omit<ComponentProps<typeof Link>, "className"> & {
  children: ReactNode;
  className?: string;
  variant?: ButtonVariants["variant"];
  size?: ButtonVariants["size"];
  fullWidth?: boolean;
};

/** Next.js Link styled as a real HeroUI Button (not a plain anchor skin). */
export function LinkButton({
  children,
  className,
  variant = "primary",
  size = "md",
  fullWidth = false,
  ...props
}: LinkButtonProps) {
  return (
    <Link
      {...props}
      className={cn(
        buttonVariants({ variant, size, fullWidth }),
        "button inline-flex items-center justify-center gap-2 no-underline",
        className,
      )}
      data-slot="button"
    >
      {children}
    </Link>
  );
}
