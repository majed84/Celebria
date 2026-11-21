"use client";

type PrintButtonProps = { targetId: string };

export function PrintButton({ targetId }: PrintButtonProps) {
  function printInvoice() {
    const invoice = document.getElementById(targetId);
    if (!invoice) throw new Error("تعذر العثور على الفاتورة للطباعة.");
    invoice.setAttribute("data-print-invoice", "true");
    document.body.classList.add("printing-invoice");
    window.addEventListener("afterprint", () => {
      invoice.removeAttribute("data-print-invoice");
      document.body.classList.remove("printing-invoice");
    }, { once: true });
    window.print();
  }

  return (
    <button type="button" onClick={printInvoice} className="rounded-lg border px-4 py-2 text-sm font-semibold print:hidden">
      طباعة الفاتورة
    </button>
  );
}
