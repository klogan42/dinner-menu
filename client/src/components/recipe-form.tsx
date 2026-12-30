"use client";

import { useState, KeyboardEvent } from "react";
import { useRouter } from "next/navigation";
import { ClipboardPaste, Plus, X, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Recipe, Ingredient } from "@/lib/types";
import { useCreateRecipe, useUpdateRecipe } from "@/lib/hooks";
import { parseIngredients } from "@/lib/ingredients";
import type { ImportedRecipe } from "@/lib/recipe-import";
import { theme } from "@/lib/styles";

interface RecipeFormProps {
  /** The recipe being edited. */
  recipe?: Recipe;
  /** Starting values for a new recipe. */
  initial?: ImportedRecipe;
}

const emptyIngredient = (): Ingredient => ({ name: "", amount: "", unit: "" });

export function RecipeForm({ recipe, initial }: RecipeFormProps) {
  const start = recipe ?? initial;
  const router = useRouter();
  const createRecipe = useCreateRecipe();
  const updateRecipe = useUpdateRecipe();

  const [title, setTitle] = useState(start?.title ?? "");
  const [description, setDescription] = useState(start?.description ?? "");
  const [tags, setTags] = useState<string[]>(recipe?.tags ?? []);
  const [tagInput, setTagInput] = useState("");
  const [ingredients, setIngredients] = useState<Ingredient[]>(
    start?.ingredients.length ? start.ingredients : [emptyIngredient()]
  );
  const [steps, setSteps] = useState<string[]>(
    start?.steps.length ? start.steps : [""]
  );
  const [prepTime, setPrepTime] = useState(start?.prepTimeMinutes ?? 0);
  const [cookTime, setCookTime] = useState(start?.cookTimeMinutes ?? 0);
  const [pasting, setPasting] = useState(false);
  const [pasted, setPasted] = useState("");
  const [servings, setServings] = useState(start?.servings ?? 4);

  const handleTagKeyDown = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "Enter" && tagInput.trim()) {
      e.preventDefault();
      const newTag = tagInput.trim().toLowerCase();
      if (!tags.includes(newTag)) setTags([...tags, newTag]);
      setTagInput("");
    }
  };

  const updateIngredient = (i: number, field: keyof Ingredient, value: string) => {
    const updated = [...ingredients];
    updated[i] = { ...updated[i], [field]: value };
    setIngredients(updated);
  };

  const addPasted = () => {
    setIngredients([...ingredients.filter((i) => i.name.trim()), ...parseIngredients(pasted)]);
    setPasted("");
    setPasting(false);
  };

  const updateStep = (i: number, value: string) => {
    const updated = [...steps];
    updated[i] = value;
    setSteps(updated);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const data = {
      title,
      description,
      tags,
      ingredients: ingredients.filter((i) => i.name.trim()),
      steps: steps.filter((s) => s.trim()),
      prepTimeMinutes: prepTime,
      cookTimeMinutes: cookTime,
      servings,
      sourceUrl: start?.sourceUrl ?? "",
      isFavorite: recipe?.isFavorite ?? false,
    };

    try {
      if (recipe) {
        await updateRecipe.mutateAsync({ id: recipe.id, recipe: data });
        router.push(`/recipes/${recipe.id}`);
      } else {
        await createRecipe.mutateAsync(data);
        router.push("/");
      }
    } catch {
      // The error banner explains; keep the form so nothing typed is lost.
    }
  };

  const isSubmitting = createRecipe.isPending || updateRecipe.isPending;

  return (
    <form onSubmit={handleSubmit} className="space-y-6">
      {/* Details */}
      <Card className={theme.card}>
        <CardHeader>
          <CardTitle className={theme.cardTitle}>Details</CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          <div>
            <Label htmlFor="title" className="font-display">Title</Label>
            <Input
              id="title"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="What's for dinner?"
              required
              className={theme.input}
            />
          </div>
          <div>
            <Label htmlFor="description" className="font-display">Description</Label>
            <Textarea
              id="description"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="A short description..."
              rows={2}
              className={theme.input}
            />
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 sm:gap-4">
            <div>
              <Label htmlFor="prepTime" className="font-display">Prep (min)</Label>
              <Input id="prepTime" type="number" min={0} value={prepTime} onChange={(e) => setPrepTime(Number(e.target.value))} className={theme.input} />
            </div>
            <div>
              <Label htmlFor="cookTime" className="font-display">Cook (min)</Label>
              <Input id="cookTime" type="number" min={0} value={cookTime} onChange={(e) => setCookTime(Number(e.target.value))} className={theme.input} />
            </div>
            <div>
              <Label htmlFor="servings" className="font-display">Servings</Label>
              <Input id="servings" type="number" min={1} value={servings} onChange={(e) => setServings(Number(e.target.value))} className={theme.input} />
            </div>
          </div>
          <div>
            <Label className="font-display">Tags</Label>
            <div className="flex flex-wrap gap-1.5 mb-2">
              {tags.map((tag) => (
                <Badge key={tag} className="bg-amber-100 text-amber-800 gap-1 px-2.5 py-1 text-sm">
                  {tag}
                  <button type="button" onClick={() => setTags(tags.filter((t) => t !== tag))} aria-label={`Remove tag ${tag}`} className="p-0.5">
                    <X className="size-3.5" />
                  </button>
                </Badge>
              ))}
            </div>
            <Input
              value={tagInput}
              onChange={(e) => setTagInput(e.target.value)}
              onKeyDown={handleTagKeyDown}
              placeholder="Type a tag and press Enter" aria-label="Add a tag"
              className={theme.input}
            />
          </div>
        </CardContent>
      </Card>

      {/* Ingredients */}
      <Card className={theme.card}>
        <CardHeader>
          <CardTitle className={theme.cardTitle}>Ingredients</CardTitle>
        </CardHeader>
        <CardContent className="space-y-3">
          {ingredients.map((ing, i) => (
            <div key={i} className="flex flex-col sm:flex-row gap-2 sm:items-end border-b border-amber-100 pb-3 sm:border-0 sm:pb-0 last:border-0 last:pb-0">
              <div className="flex-1">
                <Label className="sm:hidden font-display">Name</Label>
                {i === 0 && <Label className="hidden sm:block font-display">Name</Label>}
                <Input value={ing.name} onChange={(e) => updateIngredient(i, "name", e.target.value)} placeholder="Ingredient" aria-label={`Ingredient ${i + 1} name`} className={theme.input} />
              </div>
              <div className="flex gap-2 items-end">
                <div className="flex-1 sm:w-20 sm:flex-none">
                  <Label className="sm:hidden font-display">Amount</Label>
                  {i === 0 && <Label className="hidden sm:block font-display">Amt</Label>}
                  <Input value={ing.amount} onChange={(e) => updateIngredient(i, "amount", e.target.value)} placeholder="1" aria-label={`Ingredient ${i + 1} amount`} className={theme.input} />
                </div>
                <div className="flex-1 sm:w-20 sm:flex-none">
                  <Label className="sm:hidden font-display">Unit</Label>
                  {i === 0 && <Label className="hidden sm:block font-display">Unit</Label>}
                  <Input value={ing.unit} onChange={(e) => updateIngredient(i, "unit", e.target.value)} placeholder="cup" aria-label={`Ingredient ${i + 1} unit`} className={theme.input} />
                </div>
                {ingredients.length > 1 && (
                  <Button type="button" variant="ghost" size="icon" onClick={() => setIngredients(ingredients.filter((_, j) => j !== i))} aria-label={`Remove ingredient ${i + 1}`} className="text-stone-400 hover:text-red-500 shrink-0 min-h-[44px] min-w-[44px]">
                    <Trash2 className="size-5" />
                  </Button>
                )}
              </div>
            </div>
          ))}
          {pasting ? (
            <div className="space-y-2">
              <Label htmlFor="paste" className="font-display">One ingredient per line</Label>
              <Textarea
                id="paste"
                autoFocus
                value={pasted}
                onChange={(e) => setPasted(e.target.value)}
                placeholder={"2 cups rice\n1 onion, diced\n1 lb ground beef"}
                rows={6}
                className={theme.input}
              />
              <div className="flex gap-2">
                <Button type="button" onClick={addPasted} disabled={!pasted.trim()} className={`${theme.buttonPrimary} min-h-[44px]`}>
                  Add These
                </Button>
                <Button type="button" variant="outline" onClick={() => setPasting(false)} className={`${theme.buttonOutline} min-h-[44px]`}>
                  Cancel
                </Button>
              </div>
            </div>
          ) : (
            <div className="flex flex-wrap gap-2">
              <Button type="button" variant="outline" onClick={() => setPasting(true)} className={`${theme.buttonOutline} min-h-[44px]`}>
                <ClipboardPaste className="size-4" /> Paste a List
              </Button>
              <Button type="button" variant="outline" onClick={() => setIngredients([...ingredients, emptyIngredient()])} className={`${theme.buttonOutline} min-h-[44px]`}>
                <Plus className="size-4" /> Add Ingredient
              </Button>
            </div>
          )}
        </CardContent>
      </Card>

      {/* Steps */}
      <Card className={theme.card}>
        <CardHeader>
          <CardTitle className={theme.cardTitle}>Steps</CardTitle>
        </CardHeader>
        <CardContent className="space-y-3">
          {steps.map((step, i) => (
            <div key={i} className="flex gap-2 items-start">
              <span className="text-base font-display text-amber-600 mt-2.5 w-6 text-right shrink-0">
                {i + 1}.
              </span>
              <Textarea value={step} onChange={(e) => updateStep(i, e.target.value)} placeholder="Describe this step..." aria-label={`Step ${i + 1}`} rows={2} className={`flex-1 text-base ${theme.input}`} />
              {steps.length > 1 && (
                <Button type="button" variant="ghost" size="icon" onClick={() => setSteps(steps.filter((_, j) => j !== i))} aria-label={`Remove step ${i + 1}`} className="text-stone-400 hover:text-red-500 shrink-0 mt-1 min-h-[44px] min-w-[44px]">
                  <Trash2 className="size-5" />
                </Button>
              )}
            </div>
          ))}
          <Button type="button" variant="outline" onClick={() => setSteps([...steps, ""])} className={`${theme.buttonOutline} min-h-[44px]`}>
            <Plus className="size-4" /> Add Step
          </Button>
        </CardContent>
      </Card>

      {/* Submit */}
      <div className="flex gap-3">
        <Button type="submit" disabled={isSubmitting} className={`${theme.buttonPrimary} min-h-[44px] px-6`}>
          {isSubmitting ? "Saving..." : recipe ? "Update Recipe" : "Create Recipe"}
        </Button>
        <Button type="button" variant="outline" onClick={() => router.back()} className={`${theme.buttonOutline} min-h-[44px] px-6`}>
          Cancel
        </Button>
      </div>
    </form>
  );
}
