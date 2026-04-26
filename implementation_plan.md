# Plan de Implementación: Mejoras en Órdenes de Compra

Este plan detalla los cambios necesarios para habilitar la recepción parcial de productos, el historial de las órdenes de compra y el registro de facturas emitidas por los proveedores.

## User Review Required
> [!IMPORTANT]
> Revisa este plan para confirmar si la forma en la que abordaremos las Facturas y Recepciones Parciales se ajusta a lo que tú y tu socio esperan.

## Propuesta de Cambios

### 1. `src/types.ts`
Actualizaremos los tipos de datos para soportar recepciones parciales y facturas:
- **`PurchaseOrderItem`**: Añadiremos `receivedQuantity?: number` para saber cuántos han llegado del total solicitado.
- **`PurchaseOrder`**: 
  - Añadiremos el estado `'partial'`.
  - Añadiremos `history`: Un arreglo para registrar cada vez que se reciben productos (qué día, cuántos y de qué productos). Esto servirá para calcular cuánto tardaron en llegar.
  - Añadiremos `invoiceDetails`: Un objeto para guardar los datos de la "Factura de Compra" (Número de Factura, Fecha de Emisión, etc.).

### 2. `src/context/AppContext.tsx`
- **Nuevo método `receivePurchaseOrderItems`**: En lugar de simplemente marcar una orden como "completada" y sumar todo el stock, crearemos una función que reciba exactamente qué cantidades llegaron. 
- Esta función sumará el stock real ingresado, actualizará el `receivedQuantity` de la orden, agregará un registro al historial (`history`) y cambiará el estado a `'partial'` o `'completed'` dependiendo de si llegó todo o si el usuario decide cerrarla.

### 3. `src/pages/PurchaseOrders.tsx`
- **Modal de Recepción**: Cuando se haga clic en "Recibir", se abrirá un modal listando los productos pendientes. El usuario podrá ingresar cuántos llegaron realmente en esta entrega.
- **Registro de Factura**: En este mismo modal (o al finalizar la orden), se ofrecerán campos opcionales para ingresar los detalles de la **Factura de Compra** del proveedor (Nº de Factura, monto real cobrado).
- **Historial Expandible**: Al igual que en la Gestión de Cajas, se podrá expandir una Orden de Compra para ver:
  - **Línea de tiempo**: Cuándo se creó, y cuándo se hicieron recepciones parciales.
  - **Días de retraso/entrega**: Calcularemos los días transcurridos desde la creación hasta la recepción.
  - **Factura asociada**: Visualización rápida del número de factura.

## Open Questions
> [!NOTE]
> 1. **Facturas de Compra**: ¿Deseas que los datos de la Factura de Compra (Nº de documento) se asocien directamente a la Orden de Compra, o prefieres que sea un módulo/pestaña completamente separado? (Recomiendo asociarla a la OC para mantener la trazabilidad de qué productos trajo esa factura).
> 2. **Cierre de Recepciones**: Si pides 10 productos y solo llegan 8, el estado será "Incompleto" (`partial`). ¿Te parece bien que haya un botón explícito de "Forzar Cierre" por si el proveedor te avisa que los otros 2 nunca llegarán?

## Verification Plan
1. Crear una OC de prueba con varios artículos.
2. Hacer una recepción parcial y verificar que el stock suba solo por la cantidad recibida y el estado cambie a "Incompleto".
3. Verificar que el Historial refleje la fecha de recepción.
4. Agregar los detalles de la Factura de Compra y comprobar que se visualicen en el panel expandible.
