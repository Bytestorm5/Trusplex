/** Hover/focus tooltip above the wrapped element. */
export interface TooltipProps {
  label: string;
  /** Fragment Mono — for raw values and ids. */
  mono?: boolean;
  children: React.ReactNode;
}
export declare function Tooltip(props: TooltipProps): JSX.Element;
