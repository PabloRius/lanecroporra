"use client";

import { Moon, Sun } from "lucide-react";
import { useTheme } from "next-themes";

export function ModeToggle() {
  const { resolvedTheme, setTheme } = useTheme();

  return (
    <button
      type="button"
      onClick={() => setTheme(resolvedTheme === "dark" ? "light" : "dark")}
      className="relative grid h-9 w-9 place-items-center rounded-sm text-foreground/80 hover:bg-accent hover:text-foreground"
      aria-label="Cambiar entre tema claro y oscuro"
    >
      <Sun className="h-4 w-4 transition-all dark:scale-0" />
      <Moon className="absolute h-4 w-4 scale-0 transition-all dark:scale-100" />
    </button>
  );
}
