const test = require('node:test');
const assert = require('node:assert/strict');

const pricing = require('../lib/pricing');
const invoice = require('../lib/invoice');

// This mirrors the line shape created in routes/orders.js and stored on an order.
// All test data stays in memory; none of these modules reads data/db.json.
function riceOrder() {
  const items = [{
    id: 1,
    sku: 'RICE-1',
    name: 'Rice',
    hsn: '1006',
    price: 1000,
    qty: 2
  }];
  const billed = pricing.computeTotals(items, 'SAVE10');

  return {
    id: 9001,
    customer: 'In-memory customer',
    paymentMode: 'cash',
    status: 'completed',
    items,
    coupon: 'SAVE10',
    subtotal: billed.subtotal,
    discount: billed.discount,
    tax: billed.tax,
    total: billed.total
  };
}

test('CURRENT BEHAVIOUR: order pricing uses HSN and caps the pre-tax coupon discount', () => {
  const order = riceOrder();
  const billed = pricing.computeTotals(order.items, order.coupon);

  assert.deepEqual({
    subtotal: billed.subtotal,
    discount: billed.discount,
    taxable: billed.taxable,
    tax: billed.tax,
    cgst: billed.cgst,
    sgst: billed.sgst,
    total: billed.total,
    lineGstPercent: billed.lines[0].gstPercent
  }, {
    subtotal: 2000,
    discount: 150,
    taxable: 1850,
    tax: 92.5,
    cgst: 46.25,
    sgst: 46.25,
    total: 1942.5,
    lineGstPercent: 5
  });
});

test('invoice uses the billed GST rates, discount, tax split, and total', () => {
  const order = riceOrder();
  const figures = invoice.computeInvoiceFigures(order);

  assert.deepEqual({
    subtotal: figures.subtotal,
    discount: figures.discount,
    tax: figures.tax,
    cgst: figures.cgst,
    sgst: figures.sgst,
    total: figures.total,
    gstPercent: figures.rows[0].gstPercent,
    lineTax: figures.rows[0].lineTax
  }, {
    subtotal: order.subtotal,
    discount: order.discount,
    tax: order.tax,
    cgst: 46.25,
    sgst: 46.25,
    total: order.total,
    gstPercent: 5,
    lineTax: 92.5
  });

  const html = invoice.render(order);
  assert.match(html, /<td>CGST<\/td>/);
  assert.match(html, /<td>SGST<\/td>/);
});

test('invoice renders the billed total and omits the reconciliation warning when figures match', () => {
  const order = riceOrder();
  const figures = invoice.computeInvoiceFigures(order);

  assert.equal(figures.total, order.total);

  const html = invoice.render(order);
  assert.doesNotMatch(html, /Invoice computed total/);
  assert.match(html, /Invoice Total<\/td><td class="r">[^<]*1942\.50/);
});

test('invoice and order pricing both treat decimal gstRate as a fractional rate', () => {
  const items = [{ id: 2, name: 'Dal', hsn: '0713', gstRate: 0.05, price: 100, qty: 1 }];
  const billed = pricing.computeTotals(items, '');
  const invoiced = invoice.computeInvoiceFigures({ items, coupon: '' });

  assert.equal(billed.tax, 5);
  assert.equal(billed.total, 105);
  assert.equal(invoiced.tax, 5);
  assert.equal(invoiced.rows[0].gstPercent, 5);
  assert.equal(invoiced.total, 105);
});
