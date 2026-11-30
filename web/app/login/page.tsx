import { redirect } from "next/navigation";

// The dashboard is open access; old login links go straight to it.
export default function Login() {
  redirect("/");
}
