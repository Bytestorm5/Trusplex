/** Square icon-only button; always carries an accessible label. */
export interface IconButtonProps {
  variant?: "ghost" | "secondary";
  size?: "sm" | "md" | "lg";
  /** Required accessible name (also the tooltip title). */
  label: string;
  disabled?: boolean;
  onClick?: (e: React.MouseEvent) => void;
  /** The icon element (a 15px SVG, e.g. Lucide). */
  children: React.ReactNode;
}
export declare function IconButton(props: IconButtonProps): JSX.Element;
