import type { ComponentProps } from "react";

export type CardProps = ComponentProps<"div"> & {
  padded?: boolean;
  tone?: "canvas" | "surface";
};

export function Card({ padded = true, tone = "canvas", className, ...props }: CardProps) {
  const classes = ["campus-card", `campus-card--${tone}`, padded && "campus-card--padded", className];

  return <div {...props} className={classes.filter(Boolean).join(" ")} />;
}
