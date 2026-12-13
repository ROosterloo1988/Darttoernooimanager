import { redirect } from "next/navigation";
import { huidigeGebruiker } from "@/lib/auth";

export default async function Start() {
  redirect((await huidigeGebruiker()) ? "/dashboard" : "/inloggen");
}
