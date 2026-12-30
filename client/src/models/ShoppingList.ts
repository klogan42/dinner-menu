import mongoose, { Schema } from "mongoose";

export interface IShoppingList {
  userId: string;
  checked: { key: string; at: Date }[];
  items: { id: string; name: string }[];
}

const ShoppingListSchema = new Schema<IShoppingList>({
  userId: { type: String, required: true, unique: true },
  checked: [new Schema({ key: String, at: Date }, { _id: false })],
  items: [new Schema({ id: String, name: String }, { _id: false, id: false })],
});

export const ShoppingList =
  (mongoose.models.ShoppingList as mongoose.Model<IShoppingList>) ||
  mongoose.model<IShoppingList>("ShoppingList", ShoppingListSchema);
