/** Removable token chip for filters and lists. */
export interface TagProps {
  /** Fragment Mono — for machine values. */
  mono?: boolean;
  /** Shows an × remove affordance. */
  onRemove?: () => void;
  children?: React.ReactNode;
}
export declare function Tag(props: TagProps): JSX.Element;
