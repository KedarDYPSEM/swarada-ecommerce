import React from 'react';
import { Printer, Truck, X } from 'lucide-react';
import SwaradaShippingLabel, { printPrintableElement } from './SwaradaShippingLabel';

export const BatchLabelPrintModal = ({ orders = [], onClose, onPrinted }) => {
  if (!orders || orders.length === 0) return null;

  const handleBatchPrint = () => {
    if (typeof onPrinted === 'function') {
      onPrinted(orders.map((o) => o.id).filter(Boolean));
    }
    printPrintableElement('batch-shipping-labels-printable');
  };

  return (
    <div className="fixed inset-0 bg-black/75 z-50 flex items-end sm:items-center justify-center p-2 sm:p-4">
      <div className="bg-white rounded-lg max-w-2xl w-full shadow-2xl max-h-[92dvh] flex flex-col overflow-hidden">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-neutral-200 p-3.5 sm:p-5 pb-3 shrink-0 bg-white">
          <div className="flex items-center gap-2 min-w-0">
            <Truck className="w-5 h-5 text-[#641B32] shrink-0" />
            <div className="min-w-0">
              <h3 className="text-sm sm:text-base font-bold text-[#292323]">
                Batch Shipping Labels ({orders.length})
              </h3>
              <p className="text-[11px] text-neutral-500">
                Each label prints cleanly on its own page with customer address and product photos.
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={handleBatchPrint}
              className="inline-flex items-center gap-1.5 px-3 sm:px-4 py-1.5 sm:py-2 bg-[#641B32] hover:bg-[#7B1E35] text-white rounded text-xs font-bold cursor-pointer"
            >
              <Printer className="w-4 h-4" />
              <span>Print All {orders.length} Labels</span>
            </button>
            <button
              type="button"
              onClick={onClose}
              className="inline-flex items-center gap-1 px-2.5 sm:px-3 py-1.5 sm:py-2 border border-neutral-300 rounded text-xs font-medium text-neutral-700 hover:bg-neutral-100 cursor-pointer"
            >
              <X className="w-4 h-4" />
              <span>Close</span>
            </button>
          </div>
        </div>

        <div className="flex-1 min-h-0 overflow-y-auto p-3.5 sm:p-5 space-y-6">
          <div id="batch-shipping-labels-printable" className="space-y-6">
            {orders.map((ord, idx) => (
              <div key={ord.id || idx} className="batch-label-page">
                <SwaradaShippingLabel order={ord} id={`batch-label-${ord.id || idx}`} />
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
};

export default BatchLabelPrintModal;
