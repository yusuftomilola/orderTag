const buttonStyles = {
  primary: "bg-brand text-white hover:bg-brand-dark",
  secondary: "border border-line bg-surface text-ink hover:bg-canvas",
};

export type ButtonVariant = keyof typeof buttonStyles;

// Kept out of the client component module so server components can call it.
export const buttonClass = (variant: ButtonVariant = "primary") =>
  `inline-flex h-10 items-center justify-center gap-2 rounded-md px-4 text-sm font-medium transition-colors disabled:cursor-not-allowed disabled:opacity-55 ${buttonStyles[variant]}`;
