/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import type { FormEvent } from "react";
import { useState } from "react";
import { useSearchParams } from "next/navigation";
// plane imports
import { Banner } from "@makeplane/propel/components/banner";
import { Button } from "@makeplane/propel/components/button";
import { Input, InputGroup } from "@makeplane/propel/components/input";
import { HideOutline, ShowOutline } from "@makeplane/propel/icons";
import { API_BASE_URL } from "@plane/constants";
import { AuthService } from "@plane/services";
import { MIN_PASSWORD_LENGTH } from "@plane/utils";
// components
import { AuthHeader } from "@/app/(all)/(home)/auth-header";
import { FormHeader } from "./form-header";

const authService = new AuthService();

const ERRORS: Record<string, string> = {
  ADMIN_ALREADY_EXIST: "SchmidbaurPM ist schon eingerichtet. Bitte anmelden.",
  ADMIN_AUTHENTICATION_FAILED: "Die Angaben stimmen nicht, oder das Konto ist kein Admin.",
  ADMIN_USER_ALREADY_EXIST: "Für diesen Namen gibt es schon ein Konto.",
  ADMIN_USER_DEACTIVATED: "Dieses Konto ist gesperrt.",
  INSTANCE_NOT_CONFIGURED: "Der Server ist noch nicht bereit. Bitte kurz warten und neu laden.",
  PASSWORD_TOO_WEAK: `Das Passwort braucht mindestens ${MIN_PASSWORD_LENGTH} Zeichen und darf nicht zu leicht zu erraten sein.`,
  RATE_LIMIT_EXCEEDED: "Zu viele Versuche. Bitte eine Minute warten.",
  REQUIRED_ADMIN_EMAIL_PASSWORD_FIRST_NAME: "Bitte alle Felder ausfüllen. Namen bestehen aus Buchstaben.",
};

type TextFieldProps = {
  name: string;
  label: string;
  autoComplete: string;
  autoFocus?: boolean;
};

function TextField({ name, label, ...input }: TextFieldProps) {
  const searchParams = useSearchParams();
  return (
    <div className="w-full min-w-0 space-y-1">
      <label className="text-13 font-medium text-tertiary" htmlFor={name}>
        {label}
      </label>
      <InputGroup size="lg">
        <Input
          size="lg"
          id={name}
          name={name}
          type="text"
          required
          defaultValue={searchParams.get(name) ?? ""}
          {...input}
        />
      </InputGroup>
    </div>
  );
}

/** First name, last name and password: the setup of the server and the sign-in of its admins. */
export function InstanceNameForm({ isSetup }: { isSetup: boolean }) {
  // router
  const searchParams = useSearchParams();
  const errorCode = searchParams.get("error_message");
  // states
  const [byEmail, setByEmail] = useState(Boolean(searchParams.get("name")));
  const [showPassword, setShowPassword] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState(
    errorCode ? (ERRORS[errorCode] ?? "Das hat nicht geklappt. Bitte noch einmal versuchen.") : undefined
  );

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
      <AuthHeader />
      <div className="mt-10 flex w-full flex-grow flex-col items-center justify-center py-6">
        <div className="relative flex w-full max-w-[22.5rem] flex-col gap-6">
          <FormHeader
            heading={isSetup ? "SchmidbaurPM einrichten" : "Verwaltung"}
            subHeading={isSetup ? "Das erste Konto wird Admin." : "Nur für Admins."}
          />
          {error && <Banner placement="inline" variant="danger" role="alert" description={error} />}
          <form
            className="space-y-4"
            method="POST"
            action={`${API_BASE_URL}/api/instances/admins/${isSetup ? "sign-up" : "sign-in"}/`}
            onSubmit={(event) => void handleSubmit(event)}
          >
            <input type="hidden" name="csrfmiddlewaretoken" />
            {isSetup || !byEmail ? (
              <div className="grid gap-4 sm:grid-cols-2 [&_input]:w-full [&_input]:min-w-0">
                {/* oxlint-disable-next-line jsx_a11y/no-autofocus -- the form is all there is on this page */}
                <TextField name="first_name" label="Vorname" autoComplete="given-name" autoFocus={!errorCode} />
                <TextField name="last_name" label="Nachname" autoComplete="family-name" />
              </div>
            ) : (
              // oxlint-disable-next-line jsx_a11y/no-autofocus -- the form is all there is on this page
              <TextField name="name" label="E-Mail" autoComplete="username" autoFocus={!errorCode} />
            )}
            <div className="w-full space-y-1">
              <label className="text-13 font-medium text-tertiary" htmlFor="password">
                Passwort
              </label>
              <InputGroup size="lg">
                <Input
                  size="lg"
                  id="password"
                  name="password"
                  type={showPassword ? "text" : "password"}
                  required
                  minLength={isSetup ? MIN_PASSWORD_LENGTH : undefined}
                  autoComplete={isSetup ? "new-password" : "current-password"}
                  // oxlint-disable-next-line jsx_a11y/no-autofocus -- after an error only the password is missing
                  autoFocus={Boolean(errorCode)}
                  aria-describedby={isSetup ? "password-hint" : undefined}
                />
                <button
                  type="button"
                  aria-label={showPassword ? "Passwort verbergen" : "Passwort anzeigen"}
                  className="flex items-center justify-center text-placeholder"
                  onClick={() => setShowPassword((visible) => !visible)}
                >
                  {showPassword ? <HideOutline className="h-4 w-4" /> : <ShowOutline className="h-4 w-4" />}
                </button>
              </InputGroup>
              {isSetup && (
                <p id="password-hint" className="text-11 text-tertiary">
                  Mindestens {MIN_PASSWORD_LENGTH} Zeichen, Sonderzeichen sind nicht nötig.
                </p>
              )}
            </div>
            <div className="py-2">
              <Button
                type="submit"
                variant="primary"
                size="lg"
                stretch="full"
                loading={isSubmitting}
                disabled={isSubmitting}
                label={isSetup ? "Konto anlegen" : "Anmelden"}
              />
              {!isSetup && (
                <button
                  type="button"
                  className="mt-4 w-full text-13 text-tertiary underline underline-offset-4 hover:text-primary"
                  onClick={() => setByEmail((current) => !current)}
                >
                  {byEmail ? "Mit Namen anmelden" : "Mit E-Mail anmelden"}
                </button>
              )}
            </div>
          </form>
        </div>
      </div>
    </>
  );
}
