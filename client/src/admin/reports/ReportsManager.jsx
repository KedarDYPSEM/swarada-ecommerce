import React, { useState, useEffect, useMemo } from 'react';
import { Link } from 'react-router-dom';
import {
  DollarSign,
  TrendingUp,
  ShoppingBag,
  Receipt,
  Printer,
  FileText,
  FileSpreadsheet,
  Calendar,
  Search,
  Percent,
  Layers,
  CreditCard,
} from 'lucide-react';
import { formatPrice } from '../../lib/utils';
import adminService from '../../services/adminService';
import {
  exportJsonSheetsToXls,
  exportTablesToPdf,
  formatPdfRupee,
  printReportElement,
} from '../utils/reportExportUtils';

const getIstYmd = (offsetDays = 0) => {
  const ist = new Date(Date.now() + 5.5 * 60 * 60 * 1000 + offsetDays * 86400 * 1000);
  return ist.toISOString().slice(0, 10);
};

export const ReportsManager = () => {
  const [report, setReport] = useState(null);
  const [loading, setLoading] = useState(true);
  const [period, setPeriod] = useState('month'); // 'today' | 'yesterday' | 'week' | 'month' | 'lastMonth' | 'all' | 'custom'
  const [startDateInput, setStartDateInput] = useState('');
  const [endDateInput, setEndDateInput] = useState('');
  const [activeTab, setActiveTab] = useState('overview'); // 'overview' | 'ledger' | 'gst' | 'profit'
  const [ledgerSearch, setLedgerSearch] = useState('');

  const resolveRange = (p = period, sIn = startDateInput, eIn = endDateInput) => {
    const today = getIstYmd(0);
    if (p === 'today') return { startDate: today, endDate: today, label: `Today (${today})` };
    if (p === 'yesterday') {
      const yest = getIstYmd(-1);
      return { startDate: yest, endDate: yest, label: `Yesterday (${yest})` };
    }
    if (p === 'week') {
      const start = getIstYmd(-6);
      return { startDate: start, endDate: today, label: `Past 7 Days (${start} to ${today})` };
    }
    if (p === 'month') {
      const start = `${today.slice(0, 8)}01`;
      return { startDate: start, endDate: today, label: `This Month (${start} to ${today})` };
    }
    if (p === 'lastMonth') {
      const d = new Date(`${today}T00:00:00Z`);
      d.setUTCDate(1);
      d.setUTCMonth(d.getUTCMonth() - 1);
      const start = d.toISOString().slice(0, 10);
      const endD = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 0));
      const end = endD.toISOString().slice(0, 10);
      return { startDate: start, endDate: end, label: `Last Month (${start} to ${end})` };
    }
    if (p === 'custom') {
      return {
        startDate: sIn || undefined,
        endDate: eIn || undefined,
        label: sIn || eIn ? `${sIn || 'Start'} to ${eIn || 'Today'}` : 'Custom Range',
      };
    }
    return { startDate: undefined, endDate: undefined, label: 'All Time' };
  };

  const fetchReport = async (p = period, sIn = startDateInput, eIn = endDateInput) => {
    setLoading(true);
    try {
      const { startDate, endDate } = resolveRange(p, sIn, eIn);
      const params = {};
      if (startDate) params.startDate = startDate;
      if (endDate) params.endDate = endDate;

      const res = await adminService.getSalesReport(params);
      if (res && res.data) {
        setReport(res.data);
      }
    } catch (err) {
      console.error('Failed to load sales report:', err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchReport(period, startDateInput, endDateInput);
  }, [period]);

  const kpis = report?.kpis || {};
  const gstSummary = report?.gstSummary || { byState: [] };
  const orderLedger = report?.orderLedger || [];
  const productProfit = report?.productProfitability || [];
  const dailyBreakdown = report?.dailyBreakdown || [];
  const categoryPerformance = report?.categoryPerformance || [];
  const paymentBreakdown = report?.paymentMethodBreakdown || [];
  const rangeInfo = resolveRange(period, startDateInput, endDateInput);

  const filteredLedger = useMemo(() => {
    const q = ledgerSearch.trim().toLowerCase();
    if (!q) return orderLedger;
    return orderLedger.filter(
      (o) =>
        (o.orderNumber || '').toLowerCase().includes(q) ||
        (o.customerName || '').toLowerCase().includes(q) ||
        (o.phone || '').includes(q) ||
        (o.state || '').toLowerCase().includes(q) ||
        (o.city || '').toLowerCase().includes(q)
    );
  }, [orderLedger, ledgerSearch]);

  const handleExportXls = () => {
    const summaryRows = [
      { Metric: 'Report Period', Value: rangeInfo.label },
      { Metric: 'Total Valid Orders', Value: kpis.ordersCount || 0 },
      { Metric: 'Total Units Sold', Value: kpis.totalUnitsSold || 0 },
      { Metric: 'Gross Sales / Subtotal (INR)', Value: kpis.grossSales || 0 },
      { Metric: 'Discounts Allowed (INR)', Value: kpis.totalDiscounts || 0 },
      { Metric: 'Shipping Collected (INR)', Value: kpis.totalShipping || 0 },
      { Metric: 'Net Invoice Revenue (INR)', Value: kpis.netRevenue || 0 },
      { Metric: 'Taxable Value (Ex-GST & Shipping) (INR)', Value: kpis.taxableSales || 0 },
      { Metric: 'CGST Total (2.5% Maharashtra) (INR)', Value: gstSummary.cgstTotal || 0 },
      { Metric: 'SGST Total (2.5% Maharashtra) (INR)', Value: gstSummary.sgstTotal || 0 },
      { Metric: 'IGST Total (Interstate) (INR)', Value: gstSummary.igstTotal || 0 },
      { Metric: 'Total GST Liability (INR)', Value: kpis.totalTax || 0 },
      { Metric: 'Cost of Goods Sold (COGS) (INR)', Value: kpis.totalCostOfGoods || 0 },
      { Metric: 'Estimated Gross Profit (INR)', Value: kpis.grossProfit || 0 },
      { Metric: 'Gross Margin (%)', Value: kpis.grossMarginPct || 0 },
      { Metric: 'Website Store Orders / Revenue (INR)', Value: `${kpis.websiteOrdersCount || 0} / ${kpis.websiteRevenue || 0}` },
      { Metric: 'WhatsApp Billing Orders / Revenue (INR)', Value: `${kpis.whatsappOrdersCount || 0} / ${kpis.whatsappRevenue || 0}` },
      { Metric: 'Paid Revenue Collected (INR)', Value: kpis.paidRevenue || 0 },
      { Metric: 'Pending / COD Receivable (INR)', Value: kpis.pendingRevenue || 0 },
      { Metric: 'Cancelled Orders / Value (INR)', Value: `${kpis.cancelledCount || 0} / ${kpis.cancelledAmount || 0}` },
    ];

    const ledgerRows = orderLedger.map((o) => ({
      Date: o.dateIst,
      'Invoice / Order No': o.orderNumber,
      Channel: o.channel,
      Customer: o.customerName,
      Phone: o.phone,
      City: o.city,
      State: o.state,
      Pincode: o.pincode,
      Units: o.units,
      'Weight (kg)': o.weightKg,
      'Subtotal (INR)': o.subtotal,
      'Discount (INR)': o.discountAmount,
      'Shipping (INR)': o.shippingAmount,
      'Taxable Value (INR)': o.taxableValue,
      'CGST (INR)': o.cgst,
      'SGST (INR)': o.sgst,
      'IGST (INR)': o.igst,
      'Total GST (INR)': o.gstAmount,
      'Invoice Total (INR)': o.totalAmount,
      'Cost Price (INR)': o.costOfGoods,
      'Est. Profit (INR)': o.profit,
      'Payment Method': o.paymentMethod,
      'Payment Status': o.paymentStatus,
      'Order Status': o.status,
    }));

    const gstRows = (gstSummary.byState || []).map((st) => ({
      State: st.state,
      'Supply Type': st.isIntrastate ? 'Intra-State (CGST+SGST)' : 'Inter-State (IGST)',
      Orders: st.orderCount,
      'Taxable Value (INR)': st.taxableValue,
      'CGST (INR)': st.cgst,
      'SGST (INR)': st.sgst,
      'IGST (INR)': st.igst,
      'Total GST (INR)': st.totalGst,
      'Invoice Total (INR)': st.invoiceTotal,
    }));

    const profitRows = productProfit.map((p) => ({
      SKU: p.sku,
      'Product Name': p.name,
      'Units Sold': p.unitsSold,
      'Taxable Sales (INR)': p.taxableTotal,
      'GST (INR)': p.taxTotal,
      'Total Sales (INR)': p.totalRevenue,
      'Cost Price (INR)': p.costTotal,
      'Est. Profit (INR)': p.profit,
      'Margin (%)': p.marginPct,
    }));

    const dailyRows = dailyBreakdown.map((d) => ({
      Date: d.date,
      Orders: d.ordersCount,
      Units: d.unitsSold,
      'Taxable Value (INR)': d.taxableValue,
      'GST (INR)': d.tax,
      'Revenue (INR)': d.revenue,
      'Cost Price (INR)': d.costOfGoods,
      'Est. Profit (INR)': d.profit,
    }));

    const safeTag = rangeInfo.label.replace(/[^a-zA-Z0-9-_]+/g, '_').slice(0, 32);
    exportJsonSheetsToXls(
      [
        { name: 'Executive Summary', rows: summaryRows },
        { name: 'Invoice & Order Ledger', rows: ledgerRows },
        { name: 'GST Tax By State', rows: gstRows },
        { name: 'Profit By Product', rows: profitRows },
        { name: 'Daily Sales & Profit', rows: dailyRows },
      ],
      `Swarada-Accounting-Report-${safeTag}.xls`
    );
  };

  const handleExportPdf = () => {
    const safeTag = rangeInfo.label.replace(/[^a-zA-Z0-9-_]+/g, '_').slice(0, 32);
    exportTablesToPdf({
      title: `Accounting, Profit & GST Report — ${rangeInfo.label}`,
      subtitle: `Generated: ${new Date().toLocaleString('en-IN')}`,
      filename: `Swarada-Accounting-Report-${safeTag}.pdf`,
      orientation: 'landscape',
      summaryPairs: [
        { label: 'Net Revenue', value: formatPdfRupee(kpis.netRevenue) },
        { label: 'Taxable Sales', value: formatPdfRupee(kpis.taxableSales) },
        { label: 'Total GST', value: formatPdfRupee(kpis.totalTax) },
        { label: 'Est. Gross Profit', value: `${formatPdfRupee(kpis.grossProfit)} (${kpis.grossMarginPct || 0}%)` },
      ],
      tables: [
        {
          heading: '1. GST Tax Summary by State (Home State: Maharashtra)',
          columns: ['State', 'Supply Type', 'Orders', 'Taxable Value', 'CGST', 'SGST', 'IGST', 'Total GST', 'Invoice Total'],
          rows: (gstSummary.byState || []).map((st) => [
            st.state,
            st.isIntrastate ? 'Intra-State' : 'Inter-State',
            st.orderCount,
            formatPdfRupee(st.taxableValue),
            formatPdfRupee(st.cgst),
            formatPdfRupee(st.sgst),
            formatPdfRupee(st.igst),
            formatPdfRupee(st.totalGst),
            formatPdfRupee(st.invoiceTotal),
          ]),
          footer: [
            'TOTAL',
            '',
            kpis.ordersCount || 0,
            formatPdfRupee(gstSummary.taxableSales),
            formatPdfRupee(gstSummary.cgstTotal),
            formatPdfRupee(gstSummary.sgstTotal),
            formatPdfRupee(gstSummary.igstTotal),
            formatPdfRupee(gstSummary.totalTax),
            formatPdfRupee(kpis.netRevenue),
          ],
        },
        {
          heading: '2. Product Profitability & Margin Ledger',
          columns: ['SKU', 'Product', 'Qty', 'Taxable', 'GST', 'Total Sales', 'Cost (COGS)', 'Profit', 'Margin %'],
          rows: productProfit.slice(0, 40).map((p) => [
            p.sku,
            p.name,
            p.unitsSold,
            formatPdfRupee(p.taxableTotal),
            formatPdfRupee(p.taxTotal),
            formatPdfRupee(p.totalRevenue),
            p.hasCostData ? formatPdfRupee(p.costTotal) : 'Not set',
            formatPdfRupee(p.profit),
            `${p.marginPct}%`,
          ]),
        },
        {
          heading: '3. Invoice / Order Accounting Register',
          fontSize: 6.8,
          columns: [
            'Date',
            'Invoice #',
            'Channel',
            'Customer',
            'State',
            'Taxable',
            'CGST',
            'SGST',
            'IGST',
            'Total',
            'Cost',
            'Profit',
            'Status',
          ],
          rows: orderLedger.slice(0, 100).map((o) => [
            o.dateIst,
            o.orderNumber,
            o.channel === 'WhatsApp Billing' ? 'WhatsApp' : 'Website',
            o.customerName,
            o.state,
            formatPdfRupee(o.taxableValue),
            formatPdfRupee(o.cgst),
            formatPdfRupee(o.sgst),
            formatPdfRupee(o.igst),
            formatPdfRupee(o.totalAmount),
            formatPdfRupee(o.costOfGoods),
            formatPdfRupee(o.profit),
            `${o.paymentStatus}/${o.status}`,
          ]),
        },
      ],
    });
  };

  return (
    <div className="space-y-5 max-w-7xl w-full min-w-0 overflow-x-hidden">
      {/* Header + Exports */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div className="min-w-0">
          <span className="text-xs font-semibold tracking-widest uppercase text-[#C5A05A]">
            Accounting, Profit & Tax Desk
          </span>
          <h1 className="text-xl sm:text-2xl font-heading font-bold text-[#292323]">
            Detailed Sales, Profit & GST Reports
          </h1>
          <p className="text-xs text-neutral-500 mt-0.5">
            Period: <span className="font-semibold text-neutral-800">{rangeInfo.label}</span> — Print-ready P&L, CGST/SGST/IGST register & Excel export.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            disabled={loading || !report}
            onClick={() => printReportElement('sales-accounting-print-sheet', 'Swarada_Accounting_Report')}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded bg-neutral-900 hover:bg-black text-white text-xs font-bold cursor-pointer disabled:opacity-50"
          >
            <Printer className="w-3.5 h-3.5" />
            <span>Print Report</span>
          </button>
          <button
            type="button"
            disabled={loading || !report}
            onClick={handleExportPdf}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded bg-rose-700 hover:bg-rose-800 text-white text-xs font-bold cursor-pointer disabled:opacity-50"
          >
            <FileText className="w-3.5 h-3.5" />
            <span>Export PDF</span>
          </button>
          <button
            type="button"
            disabled={loading || !report}
            onClick={handleExportXls}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-bold cursor-pointer disabled:opacity-50"
          >
            <FileSpreadsheet className="w-3.5 h-3.5" />
            <span>Export XLS</span>
          </button>
        </div>
      </div>

      {/* Date Range Filters */}
      <div className="bg-white rounded-lg border border-neutral-200 p-3 sm:p-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-1.5 text-xs">
          {[
            { id: 'today', label: 'Today' },
            { id: 'yesterday', label: 'Yesterday' },
            { id: 'week', label: 'Past 7 Days' },
            { id: 'month', label: 'This Month' },
            { id: 'lastMonth', label: 'Last Month' },
            { id: 'all', label: 'All Time' },
          ].map((p) => (
            <button
              key={p.id}
              type="button"
              onClick={() => setPeriod(p.id)}
              className={`px-3 py-1.5 rounded font-semibold cursor-pointer transition-colors ${
                period === p.id
                  ? 'bg-[#641B32] text-white'
                  : 'bg-neutral-100 text-neutral-700 hover:bg-neutral-200'
              }`}
            >
              {p.label}
            </button>
          ))}
        </div>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            setPeriod('custom');
            fetchReport('custom', startDateInput, endDateInput);
          }}
          className="flex flex-wrap items-center gap-2 text-xs"
        >
          <Calendar className="w-3.5 h-3.5 text-[#641B32]" />
          <input
            type="date"
            value={startDateInput}
            onChange={(e) => setStartDateInput(e.target.value)}
            className="px-2 py-1 border border-neutral-300 rounded text-xs"
          />
          <span className="text-neutral-400">to</span>
          <input
            type="date"
            value={endDateInput}
            onChange={(e) => setEndDateInput(e.target.value)}
            className="px-2 py-1 border border-neutral-300 rounded text-xs"
          />
          <button
            type="submit"
            className="px-3 py-1.5 rounded bg-neutral-900 hover:bg-black text-white font-semibold cursor-pointer"
          >
            Apply
          </button>
        </form>
      </div>

      {/* KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
        <div className="bg-white p-4 sm:p-5 rounded-lg border border-neutral-200 shadow-xs">
          <div className="flex items-center justify-between text-neutral-500 text-xs mb-1.5">
            <span>Net Revenue</span>
            <DollarSign className="w-4 h-4 text-emerald-600" />
          </div>
          <div className="text-2xl font-black font-heading text-[#292323]">
            {loading ? '...' : formatPrice(kpis.netRevenue || 0)}
          </div>
          <div className="text-[11px] text-neutral-500 mt-1 space-y-0.5">
            <div>Gross: {formatPrice(kpis.grossSales || 0)} • Disc: -{formatPrice(kpis.totalDiscounts || 0)}</div>
            <div>Shipping: {formatPrice(kpis.totalShipping || 0)}</div>
          </div>
        </div>

        <div className="bg-white p-4 sm:p-5 rounded-lg border border-neutral-200 shadow-xs">
          <div className="flex items-center justify-between text-neutral-500 text-xs mb-1.5">
            <span>Estimated Gross Profit</span>
            <TrendingUp className="w-4 h-4 text-[#641B32]" />
          </div>
          <div className="text-2xl font-black font-heading text-emerald-700">
            {loading ? '...' : formatPrice(kpis.grossProfit || 0)}
          </div>
          <div className="text-[11px] text-neutral-500 mt-1 space-y-0.5">
            <div>Margin: <strong className="text-emerald-800">{kpis.grossMarginPct || 0}%</strong> • COGS: {formatPrice(kpis.totalCostOfGoods || 0)}</div>
            {kpis.itemsWithoutCostCount > 0 && (
              <div className="text-[10px] text-amber-700">
                {kpis.itemsWithoutCostCount} unit(s) missing Purchase Price
              </div>
            )}
          </div>
        </div>

        <div className="bg-white p-4 sm:p-5 rounded-lg border border-neutral-200 shadow-xs">
          <div className="flex items-center justify-between text-neutral-500 text-xs mb-1.5">
            <span>GST Tax Liability</span>
            <Receipt className="w-4 h-4 text-purple-700" />
          </div>
          <div className="text-2xl font-black font-heading text-[#292323]">
            {loading ? '...' : formatPrice(kpis.totalTax || 0)}
          </div>
          <div className="text-[11px] text-neutral-500 mt-1 space-y-0.5">
            <div>Taxable Sales: {formatPrice(kpis.taxableSales || 0)}</div>
            <div>
              CGST {formatPrice(gstSummary.cgstTotal || 0)} • SGST {formatPrice(gstSummary.sgstTotal || 0)} • IGST{' '}
              {formatPrice(gstSummary.igstTotal || 0)}
            </div>
          </div>
        </div>

        <div className="bg-white p-4 sm:p-5 rounded-lg border border-neutral-200 shadow-xs">
          <div className="flex items-center justify-between text-neutral-500 text-xs mb-1.5">
            <span>Orders & Receivables</span>
            <ShoppingBag className="w-4 h-4 text-[#C5A05A]" />
          </div>
          <div className="text-2xl font-black font-heading text-[#292323]">
            {loading ? '...' : `${kpis.ordersCount || 0} Orders`}
          </div>
          <div className="text-[11px] text-neutral-500 mt-1 space-y-0.5">
            <div>
              Web: {kpis.websiteOrdersCount || 0} • WhatsApp: {kpis.whatsappOrdersCount || 0}
            </div>
            <div>
              Paid: {formatPrice(kpis.paidRevenue || 0)} • Pending: {formatPrice(kpis.pendingRevenue || 0)}
            </div>
          </div>
        </div>
      </div>

      {/* Report Section Tabs */}
      <div className="flex flex-wrap items-center gap-2 border-b border-neutral-200 pb-2 text-xs">
        {[
          { id: 'overview', label: 'Overview & P&L', icon: Percent },
          { id: 'ledger', label: `Invoice Register (${orderLedger.length})`, icon: FileText },
          { id: 'gst', label: `GST Tax Report (${(gstSummary.byState || []).length} States)`, icon: Receipt },
          { id: 'profit', label: `Profit by Saree & Category (${productProfit.length})`, icon: Layers },
        ].map((tab) => {
          const Icon = tab.icon;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => setActiveTab(tab.id)}
              className={`inline-flex items-center gap-1.5 px-3 py-2 rounded font-bold cursor-pointer ${
                activeTab === tab.id
                  ? 'bg-[#641B32] text-white'
                  : 'bg-white border border-neutral-200 text-neutral-700 hover:bg-neutral-50'
              }`}
            >
              <Icon className="w-3.5 h-3.5" />
              <span>{tab.label}</span>
            </button>
          );
        })}
      </div>

      {/* Printable Report Content + Active Interactive View */}
      <div id="sales-accounting-print-sheet" className="space-y-6">
        {/* Print-only Full Accounting Header */}
        <div className="hidden print:block border-b-2 border-black pb-3 space-y-1">
          <div className="text-xl font-black uppercase">Swarada Saree Center — Accounting, Profit & GST Report</div>
          <div className="text-xs font-bold">
            Period: {rangeInfo.label} | Net Revenue: {formatPrice(kpis.netRevenue)} | Taxable Sales:{' '}
            {formatPrice(kpis.taxableSales)} | Total GST: {formatPrice(kpis.totalTax)} (CGST{' '}
            {formatPrice(gstSummary.cgstTotal)}, SGST {formatPrice(gstSummary.sgstTotal)}, IGST{' '}
            {formatPrice(gstSummary.igstTotal)}) | Est. Gross Profit: {formatPrice(kpis.grossProfit)} (
            {kpis.grossMarginPct || 0}%)
          </div>
        </div>

        {/* TAB 1: Overview, Channel Split & Daily Trend */}
        <div className={activeTab === 'overview' ? 'space-y-5' : 'hidden print:block space-y-5'}>
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
            {/* P&L Accounting Statement */}
            <div className="bg-white rounded-lg border border-neutral-200 p-4 sm:p-5 space-y-3">
              <h3 className="font-heading font-bold text-sm text-[#292323]">
                Profit & Loss (P&L) Summary
              </h3>
              <table className="w-full text-xs">
                <tbody className="divide-y divide-neutral-100">
                  <tr>
                    <td className="py-2 text-neutral-600">Gross Product Sales (Subtotal)</td>
                    <td className="py-2 text-right font-semibold">{formatPrice(kpis.grossSales)}</td>
                  </tr>
                  <tr>
                    <td className="py-2 text-neutral-600">Less: Discounts Given</td>
                    <td className="py-2 text-right font-semibold text-rose-600">
                      - {formatPrice(kpis.totalDiscounts)}
                    </td>
                  </tr>
                  <tr>
                    <td className="py-2 text-neutral-600">Less: GST Output Liability (5%)</td>
                    <td className="py-2 text-right font-semibold text-purple-700">
                      - {formatPrice(kpis.totalTax)}
                    </td>
                  </tr>
                  <tr className="bg-neutral-50 font-bold">
                    <td className="py-2 px-1">Net Taxable Product Revenue</td>
                    <td className="py-2 px-1 text-right">{formatPrice(kpis.taxableSales)}</td>
                  </tr>
                  <tr>
                    <td className="py-2 text-neutral-600">Less: Purchase Cost of Goods Sold (COGS)</td>
                    <td className="py-2 text-right font-semibold text-amber-800">
                      - {formatPrice(kpis.totalCostOfGoods)}
                    </td>
                  </tr>
                  <tr className="bg-emerald-50 font-extrabold text-emerald-900">
                    <td className="py-2.5 px-1">Estimated Gross Profit ({kpis.grossMarginPct || 0}%)</td>
                    <td className="py-2.5 px-1 text-right">{formatPrice(kpis.grossProfit)}</td>
                  </tr>
                  <tr>
                    <td className="py-2 text-neutral-600">Add: Shipping Collected</td>
                    <td className="py-2 text-right font-semibold">{formatPrice(kpis.totalShipping)}</td>
                  </tr>
                  <tr>
                    <td className="py-2 text-neutral-600">Cancelled / Refunded ({kpis.cancelledCount || 0} orders)</td>
                    <td className="py-2 text-right text-neutral-500">{formatPrice(kpis.cancelledAmount)}</td>
                  </tr>
                </tbody>
              </table>
            </div>

            {/* Channel & Payment Collections */}
            <div className="bg-white rounded-lg border border-neutral-200 p-4 sm:p-5 space-y-4">
              <h3 className="font-heading font-bold text-sm text-[#292323] flex items-center gap-2">
                <CreditCard className="w-4 h-4 text-[#641B32]" />
                <span>Sales Channel & Payment Breakdown</span>
              </h3>
              <div className="grid grid-cols-2 gap-3 text-xs">
                <div className="p-3 rounded bg-[#FAF7F2] border border-amber-200">
                  <div className="text-[10px] uppercase font-bold text-neutral-500">Website Store</div>
                  <div className="text-lg font-black text-[#292323]">{formatPrice(kpis.websiteRevenue)}</div>
                  <div className="text-[11px] text-neutral-600">{kpis.websiteOrdersCount || 0} orders</div>
                </div>
                <div className="p-3 rounded bg-emerald-50 border border-emerald-200">
                  <div className="text-[10px] uppercase font-bold text-emerald-800">WhatsApp Billing</div>
                  <div className="text-lg font-black text-emerald-900">{formatPrice(kpis.whatsappRevenue)}</div>
                  <div className="text-[11px] text-emerald-700">{kpis.whatsappOrdersCount || 0} orders</div>
                </div>
              </div>

              <div className="overflow-x-auto">
                <table className="w-full text-xs text-left">
                  <thead className="bg-neutral-100 text-[10px] uppercase font-bold text-neutral-600">
                    <tr>
                      <th className="py-2 px-2.5">Payment Method</th>
                      <th className="py-2 px-2.5 text-center">Orders</th>
                      <th className="py-2 px-2.5 text-right">Amount</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-neutral-100">
                    {paymentBreakdown.map((pm) => (
                      <tr key={pm.method}>
                        <td className="py-2 px-2.5 font-semibold">{pm.method}</td>
                        <td className="py-2 px-2.5 text-center">{pm.orderCount}</td>
                        <td className="py-2 px-2.5 text-right font-bold">{formatPrice(pm.revenue)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          </div>

          {/* Daily Breakdown */}
          <div className="bg-white rounded-lg border border-neutral-200 p-4 sm:p-5 space-y-3">
            <h3 className="font-heading font-bold text-sm text-[#292323]">
              Day-Wise Sales, Tax & Profit Summary
            </h3>
            <div className="overflow-x-auto text-xs">
              <table className="w-full text-left">
                <thead className="bg-neutral-900 text-white uppercase text-[10px] tracking-wider">
                  <tr>
                    <th className="py-2 px-3">Date</th>
                    <th className="py-2 px-3 text-center">Orders</th>
                    <th className="py-2 px-3 text-center">Units</th>
                    <th className="py-2 px-3 text-right">Taxable Value</th>
                    <th className="py-2 px-3 text-right">GST</th>
                    <th className="py-2 px-3 text-right">Total Revenue</th>
                    <th className="py-2 px-3 text-right">Cost (COGS)</th>
                    <th className="py-2 px-3 text-right">Est. Profit</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-neutral-100">
                  {dailyBreakdown.length === 0 ? (
                    <tr>
                      <td colSpan={8} className="py-6 text-center text-neutral-400">
                        No orders in selected range.
                      </td>
                    </tr>
                  ) : (
                    dailyBreakdown.map((d) => (
                      <tr key={d.date} className="hover:bg-neutral-50">
                        <td className="py-2 px-3 font-mono font-semibold">{d.date}</td>
                        <td className="py-2 px-3 text-center">{d.ordersCount}</td>
                        <td className="py-2 px-3 text-center">{d.unitsSold}</td>
                        <td className="py-2 px-3 text-right">{formatPrice(d.taxableValue)}</td>
                        <td className="py-2 px-3 text-right text-purple-700">{formatPrice(d.tax)}</td>
                        <td className="py-2 px-3 text-right font-bold">{formatPrice(d.revenue)}</td>
                        <td className="py-2 px-3 text-right text-neutral-600">{formatPrice(d.costOfGoods)}</td>
                        <td className="py-2 px-3 text-right font-bold text-emerald-700">
                          {formatPrice(d.profit)}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>

        {/* TAB 2: Full Invoice / Order Register */}
        <div className={activeTab === 'ledger' ? 'space-y-3' : 'hidden print:block space-y-3'}>
          <div className="bg-white rounded-lg border border-neutral-200 p-4 sm:p-5 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="font-heading font-bold text-sm text-[#292323]">
                Invoice / Order Accounting Register ({filteredLedger.length})
              </h3>
              <div className="relative w-full sm:w-64 print-hidden">
                <Search className="w-3.5 h-3.5 text-neutral-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={ledgerSearch}
                  onChange={(e) => setLedgerSearch(e.target.value)}
                  placeholder="Filter by invoice #, customer, state..."
                  className="w-full pl-8 pr-3 py-1.5 border border-neutral-300 rounded text-xs focus:outline-none focus:border-[#641B32]"
                />
              </div>
            </div>

            <div className="overflow-x-auto text-xs">
              <table className="w-full text-left">
                <thead className="bg-neutral-900 text-white uppercase text-[10px] tracking-wider">
                  <tr>
                    <th className="py-2 px-2">Date</th>
                    <th className="py-2 px-2">Invoice #</th>
                    <th className="py-2 px-2">Customer & State</th>
                    <th className="py-2 px-2 text-center">Units</th>
                    <th className="py-2 px-2 text-right">Taxable</th>
                    <th className="py-2 px-2 text-right">CGST</th>
                    <th className="py-2 px-2 text-right">SGST</th>
                    <th className="py-2 px-2 text-right">IGST</th>
                    <th className="py-2 px-2 text-right">Total</th>
                    <th className="py-2 px-2 text-right">Cost</th>
                    <th className="py-2 px-2 text-right">Profit</th>
                    <th className="py-2 px-2">Payment</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-neutral-100">
                  {filteredLedger.map((o) => (
                    <tr key={o.id} className="hover:bg-neutral-50">
                      <td className="py-2 px-2 font-mono whitespace-nowrap">{o.dateIst}</td>
                      <td className="py-2 px-2 whitespace-nowrap">
                        <Link
                          to={`/admin/orders/${o.id}`}
                          className="font-mono font-bold text-[#641B32] hover:underline"
                        >
                          #{o.orderNumber}
                        </Link>
                        <div className="text-[10px] text-neutral-500">{o.channel}</div>
                      </td>
                      <td className="py-2 px-2">
                        <div className="font-semibold">{o.customerName}</div>
                        <div className="text-[10px] text-neutral-500">
                          {o.city}, {o.state} - {o.pincode}
                        </div>
                      </td>
                      <td className="py-2 px-2 text-center">{o.units}</td>
                      <td className="py-2 px-2 text-right whitespace-nowrap">{formatPrice(o.taxableValue)}</td>
                      <td className="py-2 px-2 text-right whitespace-nowrap">{formatPrice(o.cgst)}</td>
                      <td className="py-2 px-2 text-right whitespace-nowrap">{formatPrice(o.sgst)}</td>
                      <td className="py-2 px-2 text-right whitespace-nowrap">{formatPrice(o.igst)}</td>
                      <td className="py-2 px-2 text-right font-bold whitespace-nowrap">{formatPrice(o.totalAmount)}</td>
                      <td className="py-2 px-2 text-right whitespace-nowrap text-neutral-600">
                        {formatPrice(o.costOfGoods)}
                      </td>
                      <td className="py-2 px-2 text-right font-bold text-emerald-700 whitespace-nowrap">
                        {formatPrice(o.profit)}
                      </td>
                      <td className="py-2 px-2 whitespace-nowrap text-[10px]">
                        <div className="font-bold">{o.paymentStatus}</div>
                        <div className="text-neutral-500">{o.paymentMethod}</div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>

        {/* TAB 3: GST Tax Compliance Report */}
        <div className={activeTab === 'gst' ? 'space-y-4' : 'hidden print:block space-y-4'}>
          <div className="bg-white rounded-lg border border-neutral-200 p-4 sm:p-5 space-y-3">
            <div>
              <h3 className="font-heading font-bold text-sm text-[#292323]">
                State-Wise GST Tax Register (Home State: Maharashtra)
              </h3>
              <p className="text-[11px] text-neutral-500">
                Maharashtra deliveries split 50% CGST + 50% SGST; outside Maharashtra deliveries record 100% IGST.
              </p>
            </div>
            <div className="overflow-x-auto text-xs">
              <table className="w-full text-left">
                <thead className="bg-neutral-900 text-white uppercase text-[10px] tracking-wider">
                  <tr>
                    <th className="py-2 px-3">State</th>
                    <th className="py-2 px-3">Supply Type</th>
                    <th className="py-2 px-3 text-center">Invoices</th>
                    <th className="py-2 px-3 text-right">Taxable Value</th>
                    <th className="py-2 px-3 text-right">CGST</th>
                    <th className="py-2 px-3 text-right">SGST</th>
                    <th className="py-2 px-3 text-right">IGST</th>
                    <th className="py-2 px-3 text-right">Total GST</th>
                    <th className="py-2 px-3 text-right">Invoice Total</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-neutral-100">
                  {(gstSummary.byState || []).map((st) => (
                    <tr key={st.state} className="hover:bg-neutral-50">
                      <td className="py-2 px-3 font-bold">{st.state}</td>
                      <td className="py-2 px-3 text-[11px]">
                        {st.isIntrastate ? 'Intra-State (CGST+SGST)' : 'Inter-State (IGST)'}
                      </td>
                      <td className="py-2 px-3 text-center">{st.orderCount}</td>
                      <td className="py-2 px-3 text-right">{formatPrice(st.taxableValue)}</td>
                      <td className="py-2 px-3 text-right">{formatPrice(st.cgst)}</td>
                      <td className="py-2 px-3 text-right">{formatPrice(st.sgst)}</td>
                      <td className="py-2 px-3 text-right">{formatPrice(st.igst)}</td>
                      <td className="py-2 px-3 text-right font-bold text-purple-700">
                        {formatPrice(st.totalGst)}
                      </td>
                      <td className="py-2 px-3 text-right font-bold">{formatPrice(st.invoiceTotal)}</td>
                    </tr>
                  ))}
                </tbody>
                <tfoot className="bg-[#FAF7F2] border-t-2 border-black font-extrabold text-xs">
                  <tr>
                    <td colSpan={2} className="py-2.5 px-3 text-[#641B32]">GST TOTAL</td>
                    <td className="py-2.5 px-3 text-center">{kpis.ordersCount || 0}</td>
                    <td className="py-2.5 px-3 text-right">{formatPrice(gstSummary.taxableSales)}</td>
                    <td className="py-2.5 px-3 text-right">{formatPrice(gstSummary.cgstTotal)}</td>
                    <td className="py-2.5 px-3 text-right">{formatPrice(gstSummary.sgstTotal)}</td>
                    <td className="py-2.5 px-3 text-right">{formatPrice(gstSummary.igstTotal)}</td>
                    <td className="py-2.5 px-3 text-right text-purple-800">{formatPrice(gstSummary.totalTax)}</td>
                    <td className="py-2.5 px-3 text-right text-[#641B32]">{formatPrice(kpis.netRevenue)}</td>
                  </tr>
                </tfoot>
              </table>
            </div>
          </div>
        </div>

        {/* TAB 4: Product Profit & Category Breakdown */}
        <div className={activeTab === 'profit' ? 'grid grid-cols-1 lg:grid-cols-12 gap-5' : 'hidden print:block space-y-5'}>
          <div className="lg:col-span-8 bg-white rounded-lg border border-neutral-200 p-4 sm:p-5 space-y-3">
            <h3 className="font-heading font-bold text-sm text-[#292323]">
              Product-Wise Sales & Profitability
            </h3>
            <div className="overflow-x-auto text-xs">
              <table className="w-full text-left">
                <thead className="bg-neutral-900 text-white uppercase text-[10px] tracking-wider">
                  <tr>
                    <th className="py-2 px-2.5">Product & SKU</th>
                    <th className="py-2 px-2.5 text-center">Qty</th>
                    <th className="py-2 px-2.5 text-right">Taxable</th>
                    <th className="py-2 px-2.5 text-right">Total Sales</th>
                    <th className="py-2 px-2.5 text-right">Cost</th>
                    <th className="py-2 px-2.5 text-right">Profit</th>
                    <th className="py-2 px-2.5 text-right">Margin</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-neutral-100">
                  {productProfit.map((p, idx) => (
                    <tr key={idx} className="hover:bg-neutral-50">
                      <td className="py-2 px-2.5">
                        <div className="font-semibold text-[#292323]">{p.name}</div>
                        <div className="text-[10px] font-mono text-[#641B32]">SKU: {p.sku}</div>
                      </td>
                      <td className="py-2 px-2.5 text-center font-semibold">{p.unitsSold}</td>
                      <td className="py-2 px-2.5 text-right">{formatPrice(p.taxableTotal)}</td>
                      <td className="py-2 px-2.5 text-right font-bold">{formatPrice(p.totalRevenue)}</td>
                      <td className="py-2 px-2.5 text-right text-neutral-600">
                        {p.hasCostData ? formatPrice(p.costTotal) : '—'}
                      </td>
                      <td className="py-2 px-2.5 text-right font-bold text-emerald-700">
                        {formatPrice(p.profit)}
                      </td>
                      <td className="py-2 px-2.5 text-right font-mono">{p.marginPct}%</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          <div className="lg:col-span-4 bg-white rounded-lg border border-neutral-200 p-4 sm:p-5 space-y-3">
            <h3 className="font-heading font-bold text-sm text-[#292323]">
              Sales by Saree Category
            </h3>
            <div className="overflow-x-auto text-xs">
              <table className="w-full text-left">
                <thead className="bg-neutral-100 text-neutral-600 uppercase text-[10px] font-bold">
                  <tr>
                    <th className="py-2 px-2.5">Category</th>
                    <th className="py-2 px-2.5 text-center">Units</th>
                    <th className="py-2 px-2.5 text-right">Revenue</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-neutral-100">
                  {categoryPerformance.map((c) => (
                    <tr key={c.id}>
                      <td className="py-2 px-2.5 font-semibold">{c.name}</td>
                      <td className="py-2 px-2.5 text-center">{c.unitsSold}</td>
                      <td className="py-2 px-2.5 text-right font-bold text-[#641B32]">
                        {formatPrice(c.revenue)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};

export default ReportsManager;
