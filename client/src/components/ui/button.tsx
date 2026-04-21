import * as React from "react"
import { Slot } from "@radix-ui/react-slot"
import { cva, type VariantProps } from "class-variance-authority"

import { cn } from "@/lib/utils"

const buttonVariants = cva(
  "ui-btn inline-flex items-center justify-center gap-2 whitespace-nowrap rounded-md text-sm font-semibold tracking-wide transition-all duration-150 focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring disabled:pointer-events-none disabled:opacity-50 [&_svg]:pointer-events-none [&_svg]:size-4 [&_svg]:shrink-0" +
" hover-elevate active-elevate-2",
  {
    variants: {
      variant: {
        default:
           // @replit: no hover, and add primary border
           "bg-linear-to-b from-violet-500 via-violet-600 to-fuchsia-600 text-primary-foreground border border-primary-border shadow-[0_0_0_1px_rgba(167,139,250,0.28),0_10px_22px_rgba(139,92,246,0.45)] hover:brightness-110 hover:shadow-[0_0_0_1px_rgba(196,181,253,0.45),0_0_24px_rgba(139,92,246,0.48),0_14px_26px_rgba(76,29,149,0.66)]",
        destructive:
          "bg-linear-to-b from-red-500 to-rose-600 text-destructive-foreground shadow-sm border-destructive-border hover:brightness-110 hover:shadow-[0_0_0_1px_rgba(252,165,165,0.35),0_0_20px_rgba(239,68,68,0.35)]",
        outline:
          // @replit Shows the background color of whatever card / sidebar / accent background it is inside of.
          // Inherits the current text color. Uses shadow-xs. no shadow on active
          // No hover state
          "border [border-color:var(--button-outline)] bg-background/72 shadow-xs active:shadow-none hover:border-primary/70 hover:bg-muted/60",
        secondary:
          // @replit border, no hover, no shadow, secondary border.
          "bg-linear-to-b from-emerald-400 via-emerald-500 to-green-600 text-zinc-950 border border-secondary-border shadow-[0_0_0_1px_rgba(110,231,183,0.32),0_10px_22px_rgba(16,185,129,0.38)] hover:brightness-110 hover:shadow-[0_0_0_1px_rgba(167,243,208,0.5),0_0_22px_rgba(16,185,129,0.44),0_14px_26px_rgba(6,95,70,0.58)]",
        // @replit no hover, transparent border
        ghost: "border border-transparent hover:bg-muted/55",
        link: "text-primary underline-offset-4 hover:underline",
      },
      size: {
        // @replit changed sizes
        default: "min-h-9 px-4 py-2",
        sm: "min-h-8 rounded-md px-3 text-xs",
        lg: "min-h-10 rounded-md px-8",
        icon: "h-9 w-9",
      },
    },
    defaultVariants: {
      variant: "default",
      size: "default",
    },
  }
)

export interface ButtonProps
  extends React.ButtonHTMLAttributes<HTMLButtonElement>,
    VariantProps<typeof buttonVariants> {
  asChild?: boolean
}

const Button = React.forwardRef<HTMLButtonElement, ButtonProps>(
  ({ className, variant, size, asChild = false, ...props }, ref) => {
    const Comp = asChild ? Slot : "button"
    return (
      <Comp
        className={cn(buttonVariants({ variant, size, className }))}
        ref={ref}
        {...props}
      />
    )
  }
)
Button.displayName = "Button"

export { Button, buttonVariants }
