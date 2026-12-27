import {
  Apple,
  Baby,
  Banknote,
  Beer,
  Bell,
  Bookmark,
  BookOpen,
  Briefcase,
  Building,
  Bus,
  Calendar,
  Camera,
  Car,
  Coffee,
  CreditCard,
  DollarSign,
  Dumbbell,
  FileText,
  Folder,
  Fuel,
  Gamepad2,
  Gift,
  GraduationCap,
  Heart,
  Home,
  Hotel,
  Laptop,
  MessageSquare,
  Music,
  Pizza,
  Plane,
  Settings,
  ShoppingBag,
  ShoppingCart,
  Star,
  Tag,
  Train,
  Users,
  Utensils,
  Wallet,
  Wifi,
  Zap,
} from "lucide-react";

export const categoryIcons = {
  Home,
  Calendar,
  Car,
  Fuel,
  Tag,
  ShoppingCart,
  Wallet,
  Banknote,
  DollarSign,
  CreditCard,
  Users,
  Settings,
  Star,
  Heart,
  Bookmark,
  Bell,
  MessageSquare,
  FileText,
  Folder,
  Apple,
  Baby,
  Beer,
  BookOpen,
  Briefcase,
  Building,
  Bus,
  Camera,
  Coffee,
  Dumbbell,
  Gift,
  GraduationCap,
  Hotel,
  Laptop,
  Music,
  Pizza,
  Plane,
  Train,
  Wifi,
  Gamepad: Gamepad2,
} as const;

function normalizeIconName(name: string) {
  return name
    .trim()
    .toLowerCase()
    .replaceAll("-", "")
    .replace(/^lucide/, "")
    .replace(/icon$/, "");
}

const savedCategoryIcons = new Map(
  Object.entries({
    ...categoryIcons,
    // Older seeded categories use these names.
    ShoppingBag,
    Utensils,
    Zap,
    Gamepad2,
  }).map(([name, Icon]) => [normalizeIconName(name), { name, Icon }]),
);

export function getCategoryIcon(value: string | null | undefined) {
  return value ? savedCategoryIcons.get(normalizeIconName(value)) : undefined;
}
