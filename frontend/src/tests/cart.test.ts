import { describe, it, expect, beforeEach } from "vitest";
import { useCartStore } from "@/stores/cart.store";

describe("Cart Store Logic", () => {
  beforeEach(() => {
    useCartStore.getState().clearCart();
  });

  it("calculates subtotal correctly", () => {
    const store = useCartStore.getState();
    store.addItem({
      id: "prod-1",
      name: "Americano",
      price: 25000,
    });
    store.addItem({
      id: "prod-2",
      name: "Croissant",
      price: 20000,
    });

    expect(useCartStore.getState().subtotal()).toBe(45000);
    expect(useCartStore.getState().totalItems()).toBe(2);
  });

  it("keeps grandTotal aligned with backend without PB1 tax", () => {
    const store = useCartStore.getState();
    store.addItem({
      id: "prod-1",
      name: "Americano",
      price: 30000,
    });

    expect(useCartStore.getState().tax()).toBe(0);
    expect(useCartStore.getState().grandTotal()).toBe(30000);
  });

  it("applies voucher discount properly with Rp 1.000 digital payment floor", () => {
    const store = useCartStore.getState();
    store.addItem({
      id: "prod-1",
      name: "Americano",
      price: 40000,
    });
    store.applyVoucher("HEMAT5K", 5000);

    expect(useCartStore.getState().grandTotal()).toBe(35000);
    expect(useCartStore.getState().voucherCode).toBe("HEMAT5K");
    expect(useCartStore.getState().discountAmount).toBe(5000);

    store.applyVoucher("DISKON100K", 100000);
    expect(useCartStore.getState().grandTotal()).toBe(1000);
  });

  it("updates quantity and removes item when quantity reaches zero", () => {
    const store = useCartStore.getState();
    store.addItem({
      id: "prod-1",
      name: "Americano",
      price: 25000,
    });

    store.updateQuantity("prod-1", 1);
    expect(useCartStore.getState().items[0].quantity).toBe(2);
    expect(useCartStore.getState().subtotal()).toBe(50000);

    store.updateQuantity("prod-1", -2);
    expect(useCartStore.getState().items.length).toBe(0);
  });
});
