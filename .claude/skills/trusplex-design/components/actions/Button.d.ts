/** Primary action control. */
export interface ButtonProps {
  /** Visual weight. One primary per view. */
  variant?: "primary" | "secondary" | "ghost" | "danger";
  size?: "sm" | "md" | "lg";
  /** Optional leading icon (a 14px SVG element, e.g. Lucide). */
  icon?: React.ReactNode;
  disabled?: boolean;
  onClick?: (e: React.MouseEvent) => void;
  children?: React.ReactNode;
}
export declare function Button(props: ButtonProps): JSX.Element;
