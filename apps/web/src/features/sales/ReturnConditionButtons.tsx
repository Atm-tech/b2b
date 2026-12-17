type Condition = "Normal" | "Damage" | "Expired";

export function ReturnConditionButtons({ value, onChange, disabled }: {
  value: Condition;
  onChange: (condition: Condition) => void;
  disabled?: boolean;
}) {
  return <div className="return-category-tabs" role="group" aria-label="Return type">
    {(["Normal", "Damage", "Expired"] as const).map(condition =>
      <button key={condition} type="button" aria-pressed={value === condition} disabled={disabled}
        className={value === condition ? "primary-button" : "ghost-button"}
        onClick={() => onChange(condition)}>
        {condition === "Expired" ? "Expire" : condition}
      </button>
    )}
  </div>;
}
