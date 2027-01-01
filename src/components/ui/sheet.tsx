"use client"

import * as React from "react"
import { Drawer as SheetPrimitive } from "@base-ui/react/drawer"

import { cn } from "@/lib/utils"
import { Button } from "@/components/ui/button"
import { XIcon } from "lucide-react"

type Side = "top" | "right" | "bottom" | "left"
const SideContext = React.createContext<Side>("right")
const SWIPE = { top: "up", right: "right", bottom: "down", left: "left" } as const

/** A panel from an edge of the window. A finger can push it back out the way
    it came. */
function Sheet({ side = "right", ...props }: Omit<SheetPrimitive.Root.Props, "swipeDirection"> & { side?: Side }) {
  return (
    <SideContext value={side}>
      <SheetPrimitive.Root swipeDirection={SWIPE[side]} {...props} />
    </SideContext>
  )
}

function SheetTrigger({ ...props }: SheetPrimitive.Trigger.Props) {
  return <SheetPrimitive.Trigger data-slot="sheet-trigger" {...props} />
}

function SheetClose({ ...props }: SheetPrimitive.Close.Props) {
  return <SheetPrimitive.Close data-slot="sheet-close" {...props} />
}

function SheetPortal({ ...props }: SheetPrimitive.Portal.Props) {
  return <SheetPrimitive.Portal data-slot="sheet-portal" {...props} />
}

function SheetOverlay({ className, ...props }: SheetPrimitive.Backdrop.Props) {
  return (
    <SheetPrimitive.Backdrop
      data-slot="sheet-overlay"
      className={cn(
        "fixed inset-0 z-50 bg-scrim/90 opacity-[calc(1-var(--drawer-swipe-progress,0))] transition-opacity duration-250 ease-strong data-ending-style:opacity-0 data-starting-style:opacity-0 data-swiping:transition-none",
        className
      )}
      {...props}
    />
  )
}

const PLACE: Record<Side, string> = {
  top: "inset-x-0 top-0 max-h-[85dvh] border-b data-ending-style:[transform:translateY(-100%)] data-starting-style:[transform:translateY(-100%)]",
  bottom: "inset-x-0 bottom-0 max-h-[85dvh] rounded-t-2xl border-t data-ending-style:[transform:translateY(100%)] data-starting-style:[transform:translateY(100%)]",
  left: "inset-y-0 left-0 w-3/4 border-r sm:max-w-sm data-ending-style:[transform:translateX(-100%)] data-starting-style:[transform:translateX(-100%)]",
  right: "inset-y-0 right-0 w-3/4 border-l sm:max-w-sm data-ending-style:[transform:translateX(100%)] data-starting-style:[transform:translateX(100%)]",
}

function SheetContent({
  className,
  children,
  showCloseButton = true,
  ...props
}: SheetPrimitive.Popup.Props & {
  showCloseButton?: boolean
}) {
  const side = React.use(SideContext)
  return (
    <SheetPortal>
      <SheetOverlay />
      <SheetPrimitive.Viewport className="fixed inset-0 z-50">
        <SheetPrimitive.Popup
          data-slot="sheet-content"
          data-side={side}
          className={cn(
            // `transform`, not translate-*: Base UI sets that property itself
            // while a finger is on it, and turns the transition off.
            "absolute flex [transform:translate(var(--drawer-swipe-movement-x,0px),var(--drawer-swipe-movement-y,0px))] flex-col bg-popover bg-clip-padding text-sm text-popover-foreground shadow-(--shadow-card) transition-transform duration-250 ease-strong outline-none motion-reduce:transition-none",
            PLACE[side],
            className
          )}
          {...props}
        >
          {side === "bottom" ? <span aria-hidden className="bg-foreground/15 mx-auto mt-2 h-1 w-9 shrink-0 rounded-full" /> : null}
          <SheetPrimitive.Content className="flex min-h-0 flex-1 flex-col overflow-y-auto overscroll-contain">{children}</SheetPrimitive.Content>
          {showCloseButton && (
            <SheetPrimitive.Close
              data-slot="sheet-close"
              render={
                <Button
                  variant="ghost"
                  className="absolute top-3 right-3"
                  size="icon-sm"
                />
              }
            >
              <XIcon
              />
              <span className="sr-only">Close</span>
            </SheetPrimitive.Close>
          )}
        </SheetPrimitive.Popup>
      </SheetPrimitive.Viewport>
    </SheetPortal>
  )
}

function SheetHeader({ className, ...props }: React.ComponentProps<"div">) {
  return (
    <div
      data-slot="sheet-header"
      className={cn("flex flex-col gap-0.5 p-4", className)}
      {...props}
    />
  )
}

function SheetFooter({ className, ...props }: React.ComponentProps<"div">) {
  return (
    <div
      data-slot="sheet-footer"
      className={cn("mt-auto flex flex-col gap-2 p-4", className)}
      {...props}
    />
  )
}

function SheetTitle({ className, ...props }: SheetPrimitive.Title.Props) {
  return (
    <SheetPrimitive.Title
      data-slot="sheet-title"
      className={cn(
        "font-heading text-base font-medium text-foreground",
        className
      )}
      {...props}
    />
  )
}

function SheetDescription({
  className,
  ...props
}: SheetPrimitive.Description.Props) {
  return (
    <SheetPrimitive.Description
      data-slot="sheet-description"
      className={cn("text-sm text-muted-foreground", className)}
      {...props}
    />
  )
}

export {
  Sheet,
  SheetTrigger,
  SheetClose,
  SheetContent,
  SheetHeader,
  SheetFooter,
  SheetTitle,
  SheetDescription,
}
