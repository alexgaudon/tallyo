"use client";

import { useBlocker } from "@tanstack/react-router";
import { XIcon } from "lucide-react";
import * as DialogPrimitive from "@radix-ui/react-dialog";
import {
  type ReactNode,
  type RefObject,
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from "react";
import * as DrawerPrimitive from "vaul";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { buttonVariants } from "@/components/ui/button-variants";
import {
  Dialog,
  DialogDescription,
  DialogOverlay,
  DialogPortal,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  Drawer,
  DrawerDescription,
  DrawerOverlay,
  DrawerPortal,
  DrawerTitle,
} from "@/components/ui/drawer";
import { cn } from "@/lib/utils";

const DESKTOP_MEDIA_QUERY = "(min-width: 768px)";

function useIsDesktopDrawer() {
  const [isDesktop, setIsDesktop] = useState(() =>
    typeof window === "undefined"
      ? true
      : window.matchMedia(DESKTOP_MEDIA_QUERY).matches,
  );

  useEffect(() => {
    const mql = window.matchMedia(DESKTOP_MEDIA_QUERY);
    const onChange = () => setIsDesktop(mql.matches);
    mql.addEventListener("change", onChange);
    setIsDesktop(mql.matches);
    return () => mql.removeEventListener("change", onChange);
  }, []);

  return isDesktop;
}

const RECORD_DRAWER_WIDTHS = {
  sm: "sm:max-w-[24rem]",
  md: "sm:max-w-[32rem]",
  lg: "sm:max-w-[40rem]",
} as const;

export type RecordDrawerSize = keyof typeof RECORD_DRAWER_WIDTHS;
type ConfirmReason = "close" | "navigation";

export interface RecordDrawerProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** Visible drawer title and accessible dialog name. */
  title: ReactNode;
  /** Optional supporting sentence under the title. */
  description?: ReactNode;
  /** Secondary controls placed beside the close button in the header. */
  headerActions?: ReactNode;
  /**
   * Commit/secondary actions pinned to the bottom. On phones they stack
   * full-width; from `sm` upward they align to the right in DOM order. Pass a
   * function to receive `requestClose`, which runs the same dirty-close guard
   * as Escape, the scrim, and browser Back (for a Cancel button).
   */
  footer?: ReactNode | ((requestClose: () => void) => ReactNode);
  children: ReactNode;
  /**
   * Whether the form currently has unsaved edits. Closing via Escape, the
   * scrim, the close button, browser Back, or a nav link is then held behind a
   * discard confirmation instead of silently dropping the draft.
   */
  dirty?: boolean;
  dirtyTitle?: string;
  dirtyDescription?: string;
  discardLabel?: string;
  keepEditingLabel?: string;
  /** Called after the user confirms discarding; useful for resetting a draft. */
  onDiscard?: () => void;
  /** Desktop panel width; mobile is always a full-screen sheet. */
  size?: RecordDrawerSize;
  /** Return keyboard focus here when the drawer closes. */
  returnFocusRef?: RefObject<HTMLElement | null>;
  /** Focus this control when the drawer opens (otherwise the first control). */
  initialFocusRef?: RefObject<HTMLElement | null>;
  /** Reset internal body scroll when the selected record changes. */
  contentKey?: string | number;
  showCloseButton?: boolean;
  closeLabel?: string;
  className?: string;
  headerClassName?: string;
  bodyClassName?: string;
  footerClassName?: string;
}

interface RecordDrawerHeaderProps {
  kind: "dialog" | "drawer";
  title: ReactNode;
  description?: ReactNode;
  headerActions?: ReactNode;
  showCloseButton: boolean;
  closeLabel: string;
  onClose: () => void;
  className?: string;
}

function RecordDrawerHeader({
  kind,
  title,
  description,
  headerActions,
  showCloseButton,
  closeLabel,
  onClose,
  className,
}: RecordDrawerHeaderProps) {
  const Title = kind === "dialog" ? DialogTitle : DrawerTitle;
  const Description =
    kind === "dialog" ? DialogDescription : DrawerDescription;
  const hasDescription =
    description !== undefined && description !== null && description !== "";

  return (
    <header
      data-slot="record-drawer-header"
      className={cn(
        "flex shrink-0 items-start gap-3 border-b border-glass-border px-4 pb-3 pt-2 sm:px-6 sm:pb-4 sm:pt-4",
        className,
      )}
    >
      <div className="min-w-0 flex-1 space-y-1">
        <Title className="text-base leading-tight font-semibold tracking-tight">
          {title}
        </Title>
        {hasDescription ? (
          <Description className="text-sm leading-relaxed">
            {description}
          </Description>
        ) : null}
      </div>
      <div className="flex shrink-0 items-center gap-1">
        {headerActions}
        {showCloseButton ? (
          <Button
            type="button"
            variant="ghost"
            size="icon"
            aria-label={closeLabel}
            onClick={onClose}
            className="-mr-2 -mt-1 h-9 w-9 shrink-0 text-muted-foreground hover:text-foreground"
          >
            <XIcon className="h-4 w-4" />
          </Button>
        ) : null}
      </div>
    </header>
  );
}

/**
 * Shared record drawer: a right-side panel on desktop and a full-screen sheet
 * on phones. Header and footer stay pinned while the body scrolls in its own
 * container. Radix/Vaul own the focus trap, Escape handling, scroll lock, and
 * nested-overlay stacking; this component adds the dirty-close guard and the
 * shared record layout so every detail surface behaves the same way.
 */
interface RecordDrawerPanelProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  className?: string;
  headerProps: Omit<RecordDrawerHeaderProps, "kind">;
  bodyRef: RefObject<HTMLDivElement | null>;
  bodyClassName?: string;
  footerClassName?: string;
  footerContent: ReactNode;
  hasFooter: boolean;
  hasDescription: boolean;
  onOpenAutoFocus: (event: Event) => void;
  onCloseAutoFocus: (event: Event) => void;
  children: ReactNode;
}

function RecordDrawerBody({
  bodyRef,
  bodyClassName,
  children,
}: {
  bodyRef: RefObject<HTMLDivElement | null>;
  bodyClassName?: string;
  children: ReactNode;
}) {
  return (
    <div
      ref={bodyRef}
      data-slot="record-drawer-body"
      className={cn(
        "min-h-0 flex-1 overflow-y-auto overscroll-contain px-4 py-4 sm:px-6",
        bodyClassName,
      )}
    >
      {children}
    </div>
  );
}

function RecordDrawerFooter({
  footerClassName,
  footerContent,
}: {
  footerClassName?: string;
  footerContent: ReactNode;
}) {
  return (
    <footer
      data-slot="record-drawer-footer"
      className={cn(
        "flex shrink-0 flex-col gap-2 border-t border-glass-border px-4 py-3 sm:flex-row sm:justify-end sm:px-6 sm:py-4",
        footerClassName,
      )}
    >
      {footerContent}
    </footer>
  );
}

function RecordDrawerMobile({
  open,
  onOpenChange,
  className,
  headerProps,
  bodyRef,
  bodyClassName,
  footerClassName,
  footerContent,
  hasFooter,
  hasDescription,
  onOpenAutoFocus,
  onCloseAutoFocus,
  children,
  hasConfirm,
}: RecordDrawerPanelProps & { hasConfirm: boolean }) {
  return (
    <Drawer
      open={open}
      onOpenChange={onOpenChange}
      direction="bottom"
      shouldScaleBackground={false}
      autoFocus
    >
      <DrawerPortal data-slot="record-drawer-portal">
        <DrawerOverlay />
        <DrawerPrimitive.Content
          data-slot="record-drawer-content"
          data-record-drawer="mobile"
          {...(hasDescription ? {} : { "aria-describedby": undefined })}
          onOpenAutoFocus={onOpenAutoFocus}
          onCloseAutoFocus={onCloseAutoFocus}
          // Vaul resolves its own copy of Radix Dialog, whose layer stack does
          // not see sibling AlertDialog/Popover portals. Guarding the drawer
          // itself keeps confirmation buttons and nested pickers from being
          // treated as an outside click; Escape still closes unless our own
          // confirmation is on top.
          onPointerDownOutside={(event) => event.preventDefault()}
          onEscapeKeyDown={(event) => {
            if (hasConfirm) event.preventDefault();
          }}
          className={cn(
            "menu-surface text-foreground fixed inset-0 z-50 flex flex-col outline-hidden",
            className,
          )}
          style={{
            paddingTop: "env(safe-area-inset-top)",
            paddingBottom: "env(safe-area-inset-bottom)",
          }}
        >
          <div
            aria-hidden="true"
            className="mx-auto mt-2 h-1 w-10 shrink-0 rounded-full bg-foreground/20"
          />
          <RecordDrawerHeader kind="drawer" {...headerProps} />
          <RecordDrawerBody
            bodyRef={bodyRef}
            bodyClassName={bodyClassName}
          >
            {children}
          </RecordDrawerBody>
          {hasFooter ? (
            <RecordDrawerFooter
              footerClassName={footerClassName}
              footerContent={footerContent}
            />
          ) : null}
        </DrawerPrimitive.Content>
      </DrawerPortal>
    </Drawer>
  );
}

function RecordDrawerDesktop({
  open,
  onOpenChange,
  className,
  size,
  headerProps,
  bodyRef,
  bodyClassName,
  footerClassName,
  footerContent,
  hasFooter,
  hasDescription,
  onOpenAutoFocus,
  onCloseAutoFocus,
  children,
}: RecordDrawerPanelProps & { size: RecordDrawerSize }) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogPortal data-slot="record-drawer-portal">
        <DialogOverlay className="bg-overlay/40" />
        <DialogPrimitive.Content
          data-slot="record-drawer-content"
          data-record-drawer="desktop"
          {...(hasDescription ? {} : { "aria-describedby": undefined })}
          onOpenAutoFocus={onOpenAutoFocus}
          onCloseAutoFocus={onCloseAutoFocus}
          className={cn(
            "menu-surface motion-lens fixed inset-y-0 right-0 z-50 flex h-full w-full flex-col overflow-hidden border-l border-glass-border shadow-glass-lg outline-hidden",
            RECORD_DRAWER_WIDTHS[size],
            className,
          )}
        >
          <RecordDrawerHeader kind="dialog" {...headerProps} />
          <RecordDrawerBody
            bodyRef={bodyRef}
            bodyClassName={bodyClassName}
          >
            {children}
          </RecordDrawerBody>
          {hasFooter ? (
            <RecordDrawerFooter
              footerClassName={footerClassName}
              footerContent={footerContent}
            />
          ) : null}
        </DialogPrimitive.Content>
      </DialogPortal>
    </Dialog>
  );
}

export function RecordDrawer({
  open,
  onOpenChange,
  title,
  description,
  headerActions,
  footer,
  children,
  dirty = false,
  dirtyTitle = "Discard unsaved changes?",
  dirtyDescription = "Your edits haven't been saved. Closing now will discard them.",
  discardLabel = "Discard changes",
  keepEditingLabel = "Keep editing",
  onDiscard,
  size = "md",
  returnFocusRef,
  initialFocusRef,
  contentKey,
  showCloseButton = true,
  closeLabel = "Close",
  className,
  headerClassName,
  bodyClassName,
  footerClassName,
}: RecordDrawerProps) {
  const isDesktop = useIsDesktopDrawer();
  const bodyRef = useRef<HTMLDivElement>(null);
  const previouslyFocusedRef = useRef<HTMLElement | null>(null);
  const wasOpenRef = useRef(open);
  const confirmReturnFocusRef = useRef<HTMLElement | null>(null);
  const confirmReasonRef = useRef<ConfirmReason | null>(null);
  const allowCloseRef = useRef(false);
  const openRef = useRef(open);
  const dirtyRef = useRef(Boolean(dirty));
  const [confirmReason, setConfirmReason] = useState<ConfirmReason | null>(
    null,
  );
  const [wasOpen, setWasOpen] = useState(open);

  if (wasOpen !== open) {
    setWasOpen(open);
    if (!open) setConfirmReason(null);
  }

  useLayoutEffect(() => {
    openRef.current = open;
    dirtyRef.current = Boolean(dirty);
  }, [open, dirty]);

  useLayoutEffect(() => {
    if (open && !wasOpenRef.current) {
      const active = document.activeElement;
      if (active instanceof HTMLElement && active !== document.body) {
        previouslyFocusedRef.current = active;
      }
    }
    wasOpenRef.current = open;
  }, [open]);

  useLayoutEffect(() => {
    if (open) return;
    allowCloseRef.current = false;
  }, [open]);

  useEffect(() => {
    if (!dirty) allowCloseRef.current = false;
  }, [dirty]);

  useEffect(() => {
    if (!open || contentKey === undefined) return;
    bodyRef.current?.scrollTo({ top: 0 });
  }, [contentKey, open]);

  const openDiscardConfirm = useCallback((reason: ConfirmReason) => {
    if (confirmReasonRef.current !== null) return;
    const active = document.activeElement;
    if (active instanceof HTMLElement) {
      confirmReturnFocusRef.current = active;
    }
    confirmReasonRef.current = reason;
    setConfirmReason(reason);
  }, []);

  const blocker = useBlocker({
    disabled: !open,
    withResolver: true,
    shouldBlockFn: useCallback(() => {
      if (!openRef.current || !dirtyRef.current) return false;
      // One-shot authorization for the navigation initiated by our own
      // confirmed close; any later navigation while the drawer stays mounted
      // must be guarded again.
      if (allowCloseRef.current) {
        allowCloseRef.current = false;
        return false;
      }
      return true;
    }, []),
    enableBeforeUnload: useCallback(
      () => openRef.current && dirtyRef.current && !allowCloseRef.current,
      [],
    ),
  });

  const activeConfirmReason: ConfirmReason | null =
    confirmReason ?? (blocker.status === "blocked" ? "navigation" : null);

  useLayoutEffect(() => {
    confirmReasonRef.current = activeConfirmReason;
  }, [activeConfirmReason]);

  useLayoutEffect(() => {
    if (blocker.status !== "blocked") return;
    const active = document.activeElement;
    if (active instanceof HTMLElement && active !== document.body) {
      confirmReturnFocusRef.current = active;
    }
  }, [blocker.status]);

  const handleOpenChange = useCallback(
    (nextOpen: boolean) => {
      if (nextOpen) {
        onOpenChange(true);
        return;
      }
      if (dirtyRef.current && !allowCloseRef.current) {
        openDiscardConfirm("close");
        return;
      }
      onOpenChange(false);
    },
    [onOpenChange, openDiscardConfirm],
  );

  const handleCancelDiscard = useCallback(() => {
    setConfirmReason(null);
    confirmReasonRef.current = null;
    allowCloseRef.current = false;
    if (blocker.status === "blocked") {
      blocker.reset?.();
    }
  }, [blocker]);

  const handleConfirmDiscard = useCallback(() => {
    const blockedNavigation = blocker.status === "blocked";
    setConfirmReason(null);
    confirmReasonRef.current = null;
    if (!blockedNavigation) allowCloseRef.current = true;
    // The draft is discarded on every confirmed path, including a blocked
    // Back/URL navigation that keeps the same drawer mounted on another
    // record. Call it once, before either closing or proceeding.
    onDiscard?.();
    if (blockedNavigation) {
      blocker.proceed?.();
      return;
    }
    onOpenChange(false);
  }, [blocker, onDiscard, onOpenChange]);

  const handleOpenAutoFocus = useCallback(
    (event: Event) => {
      const target = initialFocusRef?.current;
      if (target) {
        event.preventDefault();
        target.focus({ preventScroll: true });
      }
    },
    [initialFocusRef],
  );

  const handleCloseAutoFocus = useCallback(
    (event: Event) => {
      event.preventDefault();
      const target =
        returnFocusRef?.current ?? previouslyFocusedRef.current;
      if (target && target.isConnected) {
        target.focus({ preventScroll: true });
      }
    },
    [returnFocusRef],
  );

  const handleConfirmCloseAutoFocus = useCallback((event: Event) => {
    event.preventDefault();
    const target = confirmReturnFocusRef.current;
    if (target && target.isConnected) {
      target.focus({ preventScroll: true });
    }
  }, []);

  const hasDescription =
    description !== undefined && description !== null && description !== "";

  const sharedHeaderProps = {
    title,
    description,
    headerActions,
    showCloseButton,
    closeLabel,
    onClose: () => handleOpenChange(false),
    className: headerClassName,
  };

  const requestClose = useCallback(() => {
    handleOpenChange(false);
  }, [handleOpenChange]);

  const footerContent =
    typeof footer === "function" ? footer(requestClose) : footer;
  const hasFooter =
    footerContent !== undefined && footerContent !== null && footerContent !== false;

  const confirmDialog = (
    <AlertDialog
      open={activeConfirmReason !== null}
      onOpenChange={(nextOpen) => {
        if (!nextOpen) handleCancelDiscard();
      }}
    >
      <AlertDialogContent
        overlayClassName="z-[60]"
        className="z-[60]"
        onCloseAutoFocus={handleConfirmCloseAutoFocus}
      >
        <AlertDialogHeader>
          <AlertDialogTitle>{dirtyTitle}</AlertDialogTitle>
          <AlertDialogDescription>{dirtyDescription}</AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel
            onClick={(event) => {
              event.preventDefault();
              handleCancelDiscard();
            }}
          >
            {keepEditingLabel}
          </AlertDialogCancel>
          <AlertDialogAction
            className={buttonVariants({ variant: "destructive" })}
            onClick={(event) => {
              event.preventDefault();
              handleConfirmDiscard();
            }}
          >
            {discardLabel}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );

  const panelProps: RecordDrawerPanelProps = {
    open,
    onOpenChange: handleOpenChange,
    className,
    headerProps: sharedHeaderProps,
    bodyRef,
    bodyClassName,
    footerClassName,
    footerContent,
    hasFooter,
    hasDescription,
    onOpenAutoFocus: handleOpenAutoFocus,
    onCloseAutoFocus: handleCloseAutoFocus,
    children,
  };

  if (!isDesktop) {
    return (
      <>
        <RecordDrawerMobile
          {...panelProps}
          hasConfirm={activeConfirmReason !== null}
        />
        {confirmDialog}
      </>
    );
  }

  return (
    <>
      <RecordDrawerDesktop {...panelProps} size={size} />
      {confirmDialog}
    </>
  );
}
