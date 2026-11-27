const steps = ["الخدمة", "الموعد", "التأكيد", "الدفع"];

export function FlowSteps({ current }: { current: number }) {
  return (
    <ol className="flow-steps" aria-label="خطوات الحجز">
      {steps.map((step, index) => (
        <li
          aria-current={index + 1 === current ? "step" : undefined}
          className={index + 1 <= current ? "is-current" : ""}
          key={step}
        >
          <span>{index + 1}</span>
          {step}
        </li>
      ))}
    </ol>
  );
}
