"use client"

import * as React from "react"
import * as ProgressPrimitive from "@radix-ui/react-progress"

import { cn } from "@/lib/utils"

/** Every bar needs a name, so a screen reader can say what is being measured. */
type ProgressName =
  | { label: string }
  | { "aria-label": string }
  | { "aria-labelledby": string }

type ProgressProps = Omit<React.ComponentPropsWithoutRef<typeof ProgressPrimitive.Root>, "aria-label" | "aria-labelledby"> & ProgressName

const Progress = React.forwardRef<
  React.ElementRef<typeof ProgressPrimitive.Root>,
  ProgressProps
>(({ className, value, ...rest }, ref) => {
  const { label, ...props } = rest as typeof rest & { label?: string }
  // Radix rejects anything outside 0 to 100 and would then announce no value at all.
  const shown = Math.min(100, Math.max(0, Number(value) || 0))
  return (
  <ProgressPrimitive.Root
    ref={ref}
    value={shown}
    aria-label={label}
    className={cn(
      "relative h-4 w-full overflow-hidden rounded-full bg-secondary",
      className
    )}
    {...props}
  >
    <ProgressPrimitive.Indicator
      className="h-full w-full flex-1 bg-primary transition-all"
      style={{ transform: `translateX(-${100 - shown}%)` }}
    />
  </ProgressPrimitive.Root>
  )
})
Progress.displayName = ProgressPrimitive.Root.displayName

export { Progress, type ProgressProps }
