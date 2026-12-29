/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import type { FormEvent, ReactNode } from "react";
import { useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
// plane imports
import { Banner } from "@makeplane/propel/components/banner";
import { Button } from "@makeplane/propel/components/button";
import { Input, InputGroup } from "@makeplane/propel/components/input";
import { HideOutline, ShowOutline } from "@makeplane/propel/icons";
import { API_BASE_URL } from "@plane/constants";
import { MIN_PASSWORD_LENGTH } from "@plane/utils";
// helpers
import { EAuthModes } from "@/helpers/authentication.helper";
// services
import { AuthService } from "@/services/auth.service";
// local imports
import { AuthHeaderBase } from "./auth-header";

const authService = new AuthService();

const ERRORS: Record<string, string> = {
  AUTHENTICATION_FAILED_SIGN_IN: "Name oder Passwort stimmt nicht.",
  NAME_NOT_UNIQUE: "Diesen Namen gibt es mehrfach. Bitte mit der E-Mail-Adresse anmelden.",
  REQUIRED_NAME_PASSWORD: "Bitte alle Felder ausfüllen. Namen bestehen aus Buchstaben.",
  USER_ALREADY_EXIST: "Für diesen Namen gibt es schon ein Konto. Bei gleichem Namen eine Zahl ergänzen, etwa Huber 2.",
  PASSWORD_TOO_WEAK: `Das Passwort braucht mindestens ${MIN_PASSWORD_LENGTH} Zeichen und darf nicht zu leicht zu erraten sein.`,
  SIGNUP_DISABLED: "Neue Konten legt zurzeit nur die IT an.",
  USER_ACCOUNT_DEACTIVATED: "Dieses Konto ist gesperrt. Bitte bei der IT melden.",
  RATE_LIMIT_EXCEEDED: "Zu viele Versuche. Bitte eine Minute warten.",
  INSTANCE_NOT_CONFIGURED: "SchmidbaurPM ist noch nicht eingerichtet.",
};

type TextFieldProps = {
  name: string;
  label: string;
  defaultValue?: string;
  autoComplete: string;
  autoFocus?: boolean;
};

function TextField({ name, label, ...input }: TextFieldProps) {
  return (
    <div className="min-w-0 space-y-1">
      <label htmlFor={name} className="text-13 font-medium text-tertiary">
        {label}
      </label>
      <InputGroup size="2xl">
        <Input size="2xl" id={name} name={name} type="text" required {...input} />
      </InputGroup>
    </div>
  );
}

type Props = {
  mode: EAuthModes;
  isSMTPConfigured: boolean;
  children?: ReactNode;
};

export function NameLogin({ mode, isSMTPConfigured, children }: Props) {
  // router
  const searchParams = useSearchParams();
  const errorCode = searchParams.get("error_message");
  const nextPath = searchParams.get("next_path");
  // states
  const [showPassword, setShowPassword] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState(
    errorCode ? (ERRORS[errorCode] ?? "Das hat nicht geklappt. Bitte noch einmal versuchen.") : undefined
  );
  // derived values
  const isSignUp = mode === EAuthModes.SIGN_UP;
  const typedBefore = isSignUp ? searchParams.get("first_name") : searchParams.get("name");

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const form = event.currentTarget;
    setIsSubmitting(true);
    try {
      const { csrf_token } = await authService.requestCSRFToken();
      form.querySelector("input[name=csrfmiddlewaretoken]")?.setAttribute("value", csrf_token);
      // The server answers with a redirect, so this is a regular form post.
      form.submit();
    } catch {
      setIsSubmitting(false);
      setError("SchmidbaurPM ist gerade nicht erreichbar. Bitte noch einmal versuchen.");
    }
  };

  return (
    <>
      {error && (
        <Banner
          placement="inline"
          variant="danger"
          role="alert"
          description={error}
          dismissLabel="Schließen"
          onDismiss={() => setError(undefined)}
        />
      )}
      <AuthHeaderBase
        header={isSignUp ? "Konto anlegen" : "Anmelden"}
        subHeader={isSignUp ? "Name und Passwort genügen." : "Willkommen bei SchmidbaurPM."}
      />
      {children}
      <form
        className="space-y-4"
        method="POST"
        action={`${API_BASE_URL}/auth/name/${isSignUp ? "sign-up" : "sign-in"}/`}
        onSubmit={(event) => void handleSubmit(event)}
      >
        <input type="hidden" name="csrfmiddlewaretoken" />
        {nextPath && <input type="hidden" name="next_path" value={nextPath} />}
        {isSignUp ? (
          <div className="grid gap-4 sm:grid-cols-2 [&_input]:w-full [&_input]:min-w-0">
            <TextField
              name="first_name"
              label="Vorname"
              defaultValue={typedBefore ?? ""}
              autoComplete="given-name"
              // oxlint-disable-next-line jsx_a11y/no-autofocus -- the form is all there is on this page
              autoFocus={!typedBefore}
            />
            <TextField
              name="last_name"
              label="Nachname"
              defaultValue={searchParams.get("last_name") ?? ""}
              autoComplete="family-name"
            />
          </div>
        ) : (
          <TextField
            name="name"
            label="Vor- und Nachname"
            defaultValue={typedBefore ?? ""}
            autoComplete="username"
            // oxlint-disable-next-line jsx_a11y/no-autofocus -- the form is all there is on this page
            autoFocus={!typedBefore}
          />
        )}
        <div className="space-y-1">
          <label htmlFor="password" className="text-13 font-medium text-tertiary">
            Passwort
          </label>
          <InputGroup size="2xl">
            <Input
              size="2xl"
              id="password"
              name="password"
              type={showPassword ? "text" : "password"}
              required
              minLength={isSignUp ? MIN_PASSWORD_LENGTH : undefined}
              autoComplete={isSignUp ? "new-password" : "current-password"}
              // oxlint-disable-next-line jsx_a11y/no-autofocus -- after an error only the password is missing
              autoFocus={Boolean(typedBefore)}
              aria-describedby="password-hint"
            />
            <button
              type="button"
              className="grid size-5 place-items-center"
              onClick={() => setShowPassword((visible) => !visible)}
              aria-label={showPassword ? "Passwort verbergen" : "Passwort anzeigen"}
            >
              {showPassword ? (
                <HideOutline className="size-5 text-placeholder" />
              ) : (
                <ShowOutline className="size-5 text-placeholder" />
              )}
            </button>
          </InputGroup>
          <p id="password-hint" className="text-11 text-tertiary">
            {isSignUp ? (
              `Mindestens ${MIN_PASSWORD_LENGTH} Zeichen, Sonderzeichen sind nicht nötig.`
            ) : isSMTPConfigured ? (
              <Link href="/accounts/forgot-password" className="font-medium text-accent-primary">
                Passwort vergessen?
              </Link>
            ) : (
              "Passwort vergessen? Bitte bei der IT melden."
            )}
          </p>
        </div>
        <Button
          type="submit"
          variant="primary"
          size="lg"
          stretch="full"
          loading={isSubmitting}
          disabled={isSubmitting}
          label={isSignUp ? "Konto anlegen" : "Anmelden"}
        />
      </form>
    </>
  );
}
