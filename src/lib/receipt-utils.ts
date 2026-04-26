import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import { format } from 'date-fns';
import { es } from 'date-fns/locale';
import { Sale, Company, Branch, Product } from '../types';

export const generateReceiptPDF = async (sale: Sale, company: Company | null, branch?: Branch, products: Product[] = []) => {
  const doc = new jsPDF({
    unit: 'mm',
    format: [80, 200] // Thermal printer format (80mm width)
  });

  const width = doc.internal.pageSize.getWidth();
  let currentY = 10;

  // Logo
  if (company?.logoUrl) {
    try {
      // Note: This might fail due to CORS if the image is from another domain
      // In a real app, we'd proxy this or use a base64 stored logo
      doc.addImage(company.logoUrl, 'PNG', width / 2 - 15, currentY, 30, 30);
      currentY += 35;
    } catch (e) {
      console.warn("Could not load logo for PDF:", e);
    }
  }

  // Header
  doc.setFontSize(14);
  doc.setFont('helvetica', 'bold');
  doc.text(company?.name || 'Comprobante de Venta', width / 2, currentY, { align: 'center' });
  currentY += 6;

  doc.setFontSize(8);
  doc.setFont('helvetica', 'normal');
  
  if (company?.rut) {
    doc.text(`RUT: ${company.rut}`, width / 2, currentY, { align: 'center' });
    currentY += 4;
  }

  if (branch) {
    doc.text(branch.name, width / 2, currentY, { align: 'center' });
    currentY += 4;
    if (branch.address) {
      doc.text(branch.address, width / 2, currentY, { align: 'center' });
      currentY += 4;
    }
    if (branch.phone) {
      doc.text(`Tel: ${branch.phone}`, width / 2, currentY, { align: 'center' });
      currentY += 4;
    }
  } else if (company?.address) {
    doc.text(company.address, width / 2, currentY, { align: 'center' });
    currentY += 4;
  }

  currentY += 2;
  doc.line(5, currentY, width - 5, currentY);
  currentY += 5;

  // Sale Info
  doc.setFont('helvetica', 'bold');
  doc.text(`Folio: ${sale.id.slice(-8).toUpperCase()}`, 5, currentY);
  currentY += 4;
  doc.setFont('helvetica', 'normal');
  doc.text(`Fecha: ${format(new Date(sale.date), 'dd/MM/yyyy HH:mm', { locale: es })}`, 5, currentY);
  currentY += 4;
  doc.text(`Cajero: ${sale.cashierName || sale.cashierId}`, 5, currentY);
  currentY += 4;
  if (sale.customerName) {
    doc.text(`Cliente: ${sale.customerName}`, 5, currentY);
    currentY += 4;
  }

  currentY += 2;

  // Table
  const tableData = sale.items.map(item => {
    const originalTotal = item.price * item.quantity;
    let discountAmt = 0;
    if (item.discount) {
      discountAmt = item.discountType === 'fixed' ? item.discount : originalTotal * (item.discount / 100);
    }
    const finalPrice = Math.round(originalTotal - discountAmt);
    
    return [
      `${item.quantity}x ${item.name}`,
      `$${finalPrice.toLocaleString('es-CL')}`
    ];
  });

  autoTable(doc, {
    startY: currentY,
    theme: 'plain',
    margin: { left: 5, right: 5 },
    styles: { fontSize: 8, cellPadding: 1 },
    columnStyles: {
      0: { cellWidth: 'auto' },
      1: { cellWidth: 20, halign: 'right' }
    },
    body: tableData,
    didDrawPage: (data) => {
      currentY = data.cursor?.y || currentY;
    }
  });

  currentY += 5;
  doc.line(5, currentY, width - 5, currentY);
  currentY += 5;

  // Totals
  doc.setFont('helvetica', 'normal');
  if (sale.totalDiscount && sale.totalDiscount > 0) {
    doc.text('Subtotal:', width - 25, currentY, { align: 'right' });
    doc.text(`$${sale.subtotal.toLocaleString('es-CL')}`, width - 5, currentY, { align: 'right' });
    currentY += 4;
    doc.text('Descuento:', width - 25, currentY, { align: 'right' });
    doc.text(`-$${sale.totalDiscount.toLocaleString('es-CL')}`, width - 5, currentY, { align: 'right' });
    currentY += 4;
  }

  doc.setFontSize(10);
  doc.setFont('helvetica', 'bold');
  doc.text('TOTAL:', width - 25, currentY, { align: 'right' });
  doc.text(`$${sale.total.toLocaleString('es-CL')}`, width - 5, currentY, { align: 'right' });
  currentY += 6;

  doc.setFontSize(8);
  doc.setFont('helvetica', 'normal');
  doc.text(`Met. Pago: ${sale.paymentMethod === 'multipago' ? 'Mixto' : sale.paymentMethod}`, 5, currentY);
  currentY += 6;

  // Footer Message
  if (company?.ticketFooter) {
    doc.setFontSize(7);
    const splitFooter = doc.splitTextToSize(company.ticketFooter, width - 10);
    doc.text(splitFooter, width / 2, currentY, { align: 'center' });
    currentY += (splitFooter.length * 4);
  }

  doc.setFontSize(6);
  doc.text('Gracias por preferirnos', width / 2, currentY + 5, { align: 'center' });

  return doc;
};
