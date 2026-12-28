# Market Stats v0.45.5

- Lectura de tickets en papel de Gadis con decimal punto o coma, cabecera de tienda y total separado de pagos, impuestos y fidelización.
- Segunda lectura local de imagen ampliada si el primer borrador Gadis no cuadra. Si no mejora con el mismo total y fecha, conserva el borrador editable.
- Distingue líneas reconocidas, importe calculado, total impreso, diferencia y cantidades sin indicar. La revisión manual sigue siendo obligatoria.
- No inventa cantidades o pesos no impresos; conserva el gasto y excluye dichas líneas de comparaciones por unidad/kg. Sin cambios en cuentas, listas ni descargas automáticas.
- Las pruebas incluidas utilizan exclusivamente datos ficticios.

- Propone pares consecutivos con la misma denominación normalizada y segunda línea marcada [O] con importe menor. Se confirma en revisión; el histórico muestra el precio medio pagado sin alterar los importes originales ni descontar dos veces. No agrupa si las cantidades/nombres no coinciden o una línea queda excluida.
