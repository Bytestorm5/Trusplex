/** Surface container: 10px radius, 1px border, shadow only in light theme. */
export interface CardProps {
  /** Optional header title (Archivo 600 16px). */
  title?: string;
  /** Header-right controls (buttons, badges). */
  actions?: React.ReactNode;
  /** Remove body padding — for tables and lists that run edge to edge. */
  flush?: boolean;
  children?: React.ReactNode;
}
export declare function Card(props: CardProps): JSX.Element;
