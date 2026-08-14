/** Underline tabs; active tab gets a 2px violet baseline. */
export interface TabsProps {
  /** Strings or {id,label,count}. */
  items: Array<string | { id: string; label: string; count?: number }>;
  active?: string;
  onChange?: (id: string) => void;
}
export declare function Tabs(props: TabsProps): JSX.Element;
