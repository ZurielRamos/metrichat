import { fileUrl, type AccountRow } from "@/services/accounts";
import { cn } from "@/lib/utils";

/** Icono de la cuenta (o su inicial), atenuado si está inhabilitada. */
export function AccountIcon({ account, size = "md" }: { account: Pick<AccountRow, "name" | "iconPath" | "isActive">; size?: "md" | "lg" }) {
  const box = size === "lg" ? "h-14 w-14 rounded-2xl text-xl" : "h-10 w-10 rounded-xl text-sm";
  const src = fileUrl(account.iconPath);
  return src ? (
    <span className={cn("flex shrink-0 items-center justify-center overflow-hidden bg-muted", box, !account.isActive && "opacity-50 grayscale")}>
      <img src={src} alt="" className="h-full w-full object-cover" />
    </span>
  ) : (
    <span className={cn("flex shrink-0 items-center justify-center bg-brand-50 font-bold text-brand-700 dark:bg-brand-700/40 dark:text-brand-100", box, !account.isActive && "opacity-50")}>
      {account.name.charAt(0).toUpperCase()}
    </span>
  );
}
