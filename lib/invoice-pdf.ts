import { join } from 'node:path';
import PDFDocument from 'pdfkit';
import type { invoiceSnapshot } from './service';

type Invoice = Awaited<ReturnType<typeof invoiceSnapshot>>;
const rubles = new Intl.NumberFormat('ru-RU', {
 style: 'currency',
 currency: 'RUB',
 currencyDisplay: 'code',
});

export function invoicePdf(invoice: Invoice): Promise<Uint8Array<ArrayBuffer>> {
 const { id, order, client, createdAt, total } = invoice;
 const pdf = new PDFDocument({
  size: 'A4',
  margin: 48,
  font: join(process.cwd(), 'node_modules/dejavu-fonts-ttf/ttf/DejaVuSans.ttf'),
  lang: 'ru-RU',
  info: { Title: `Счёт на оплату № ${id}`, CreationDate: new Date(createdAt) },
 });
 pdf.fontSize(18).text(`Счёт на оплату № ${id}`);
 pdf.moveDown(0.5).fontSize(11);
 pdf.text(`Дата: ${createdAt.slice(0, 10)} · Заказ OT-${order.id} · Версия ${order.version}`);
 pdf.text('Поставщик: OrderTrack (учебный)');
 pdf.text(`Покупатель: ${client.name}`);
 pdf.text(`Email: ${client.email}`);
 pdf.moveDown().fontSize(13).text('Позиции заказа').moveDown(0.5);

 pdf.fontSize(10);
 for (const [index, item] of order.items.entries()) {
  const name = `${index + 1}. ${item.name}`;
  const amount = (item.qty * Math.round(item.price * 100)) / 100;
  const cost = `${item.qty} × ${rubles.format(item.price)} = ${rubles.format(amount)}`;
  const height = pdf.heightOfString(name) + pdf.heightOfString(cost);
  if (pdf.y + height > pdf.page.height - pdf.page.margins.bottom) pdf.addPage();
  pdf.text(name).text(cost).moveDown(0.5);
 }
 pdf.moveDown(0.5).fontSize(13).text(`Итого к оплате по счёту: ${rubles.format(total)}`);
 pdf.moveDown(0.5).fontSize(10).text('Учебный документ. Реальная оплата по нему не производится.');

 return new Promise((resolve, reject) => {
  const chunks: Buffer[] = [];
  pdf.on('data', (chunk: Buffer) => chunks.push(chunk));
  pdf.once('end', () => resolve(new Uint8Array(Buffer.concat(chunks))));
  pdf.once('error', reject);
  pdf.end();
 });
}
