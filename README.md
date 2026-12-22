# BalcãoFácil PDV (v1.1)

Sistema PDV Desktop para Windows (com sincronização em tempo real na rede local) criado do zero, inspirado na agilidade de operação de balcão e focado em **dar baixa rápida em bebidas e itens de venda**.

## Principais Recursos

- **PDV Balcão em 1 Clique (`F1`):**
  - Grade visual por categorias coloridas + aba **Mais Vendidos (⭐)**.
  - Cards grandes com preço, saldo de estoque em tempo real e botões rápidos `-1`, `+1` e **`+Pack / Fardo`** (ex.: `+6` ou `+12` com preço promocional automático).
  - **Modo Baixa 1-Clique (⚡):** 1 toque na bebida já registra a venda e desconta do estoque instantaneamente, com botão **Desfazer** imediato.
  - **Pagamento Misto / Dividido (`F7`):** divida a mesma conta entre Pix, Dinheiro, Débito e Crédito (com preenchimento automático do restante e cálculo de troco sobre a parcela em dinheiro).
  - Suporte a **leitor de código de barras (EAN)** e atalhos de teclado (`/` busca, `F7` Dividir, `F8` Pix, `F9` Dinheiro, `F10` Débito, `F11` Crédito, `F12` Finalizar).
- **Produtos & Estoque (`F2`):** cadastro completo, packs/fardos, alerta de estoque mínimo, entrada de mercadoria, perda/quebra, contagem manual e histórico de movimentações.
- **Caixa (`F3`):** abertura de turno, sangria, suprimento, conferência e fechamento (com backup automático ao fechar o caixa).
- **Relatórios (`F4`):** faturamento, lucro bruto estimado, ticket médio, ranking de bebidas mais vendidas, detalhamento de pagamentos mistos, estorno com devolução automática ao estoque e exportação CSV.
- **Backup, Segurança & Tempo Real (`F5`):**
  - **Backup automático** diário ao abrir o PDV e ao fechar o caixa, com pasta configurável (pode apontar para **Google Drive / OneDrive**) e retenção automática dos últimos backups.
  - **Exportar e Restaurar `.db`** direto pela tela (com validação do arquivo e cópia de segurança pré-restauração automática).
  - **PIN de Gerente (4–8 dígitos):** vendas continuam em 1 clique; ações críticas (estorno, ajuste de estoque, edição de produtos, fechamento de caixa e restauração) pedem o PIN com validação no servidor.
  - **Sincronização em Tempo Real (SSE):** vendas e alterações de estoque atualizam instantaneamente em todos os PCs, tablets e celulares conectados no mesmo Wi-Fi.
  - **Logs rotativos em arquivo** (`logs/pdv-YYYY-MM-DD.log`) para diagnóstico e suporte.

## Como Rodar

- **Duplo clique no Windows:** abra `abrir-pdv.bat` na pasta do projeto.
- **Via terminal (PowerShell):**

```powershell
npm.cmd install
npm.cmd run start:desktop   # Abre o app Desktop compilado
npm.cmd run dev             # Modo desenvolvimento (Servidor + Frontend + Electron)
npm.cmd run dist:win        # Gera o instalador .exe e portátil na pasta release/
```
