import { t } from "@quickbook/translations";

const steps = ["Service", "Time", "Confirmation", "Payment"];

export function FlowSteps({ current }: { current: number }) {
  return (
    <ol className="flow-steps" aria-label={t("Booking steps")}>
      {steps.map((step, index) => (
        <li
          aria-current={index + 1 === current ? "step" : undefined}
          className={index + 1 <= current ? "is-current" : ""}
          key={step}
        >
          <span>{index + 1}</span>
          {t(step)}
        </li>
      ))}
    </ol>
  );
}
