/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { useId, useState } from "react";
import { observer } from "mobx-react";
import { FormProvider, useForm } from "react-hook-form";
// plane imports
import { localText, useTranslation } from "@plane/i18n";
import { setToast } from "@plane/blocks/toast";
import { EFileAssetType } from "@plane/types";
// components
import ProjectCommonAttributes from "@/components/project/create/common-attributes";
import { ProjectDetailFields } from "@/components/project-head/detail-fields";
import ProjectCreateHeader from "@/components/project/create/header";
import ProjectCreateButtons from "@/components/project/create/project-create-buttons";
// hooks
import { getCoverImageType, uploadCoverImage } from "@/helpers/cover-image.helper";
import { getDetailsError } from "@/helpers/project-details";
import { getKindLogo, isKindLogo } from "@/helpers/project-symbol";
import { useProject } from "@/hooks/store/use-project";
import { useProjectProfile } from "@/hooks/store/use-project-profile";
import { usePlatformOS } from "@/hooks/use-platform-os";
// plane web types
import type { TProject, TProjectProfileInput } from "@plane/types";
import { ProjectAttributes } from "./attributes";
import { getProjectFormValues } from "./utils";
import { ProjectTemplatePicker, TemplateError } from "@/components/project/templates";

export type TCreateProjectFormProps = {
  setToFavorite?: boolean;
  workspaceSlug: string;
  onClose: () => void;
  handleNextStep: (projectId: string) => void;
  data?: Partial<TProject>;
  templateId?: string;
  updateCoverImageStatus: (projectId: string, coverImage: string) => Promise<void>;
};

export const CreateProjectForm = observer(function CreateProjectForm(props: TCreateProjectFormProps) {
  const { setToFavorite, workspaceSlug, data, templateId, onClose, handleNextStep, updateCoverImageStatus } = props;
  // store
  const { t } = useTranslation();
  const { addProjectToFavorites, createProject, updateProject } = useProject();
  // states
  const [shouldAutoSyncIdentifier, setShouldAutoSyncIdentifier] = useState(true);
  const [templateError, setTemplateError] = useState<unknown>();
  const [details, setDetails] = useState<TProjectProfileInput>({});
  // form info
  const methods = useForm<TProject>({
    defaultValues: {
      ...getProjectFormValues(),
      ...data,
      template_id: templateId ?? null,
      template_copy_assignees: false,
    },
    reValidateMode: "onChange",
  });
  const { handleSubmit, reset, setValue } = methods;
  // The symbol follows the kind of project until someone picks another one
  const { logo_props: isSymbolChosen } = methods.formState.dirtyFields;
  const changeDetails = (values: TProjectProfileInput) => {
    const logo = values.kind === details.kind ? undefined : getKindLogo(values.kind);
    if (logo && !isSymbolChosen) setValue("logo_props", logo);
    setDetails(values);
  };
  const { isMobile } = usePlatformOS();
  // ties the pinned action row (outside the form) to the form
  const formId = useId();
  const handleAddToFavorites = (projectId: string) => {
    if (!workspaceSlug) return;

    addProjectToFavorites(workspaceSlug.toString(), projectId).catch(() => {
      setToast({
        type: "error",
        title: t("toast.error"),
        message: t("failed_to_remove_project_from_favorites"),
      });
    });
  };

  const { updateProfile } = useProjectProfile();

  const onSubmit = async (formData: Partial<TProject>) => {
    setTemplateError(undefined);
    // Upper case identifier
    formData.identifier = formData.identifier?.toUpperCase();
    // A template brings the symbol of its own kind of project along
    if (isKindLogo(formData.logo_props)) formData.logo_props = getKindLogo(details.kind) ?? formData.logo_props;
    const coverImage = formData.cover_image_url;
    let uploadedAssetUrl: string | null = null;

    if (coverImage) {
      const imageType = getCoverImageType(coverImage);

      if (imageType === "local_static") {
        try {
          uploadedAssetUrl = await uploadCoverImage(coverImage, {
            workspaceSlug: workspaceSlug.toString(),
            entityIdentifier: "",
            entityType: EFileAssetType.PROJECT_COVER,
            isUserAsset: false,
          });
        } catch (error) {
          console.error("Error uploading cover image:", error);
          setToast({
            type: "error",
            title: t("toast.error"),
            message: error instanceof Error ? error.message : localText("Failed to upload cover image"),
          });
          return Promise.reject(error);
        }
      } else {
        formData.cover_image = coverImage;
        formData.cover_image_asset = null;
      }
    }

    return createProject(workspaceSlug.toString(), formData)
      .then(async (res) => {
        if (uploadedAssetUrl) {
          await updateCoverImageStatus(res.id, uploadedAssetUrl);
          await updateProject(workspaceSlug.toString(), res.id, { cover_image_url: uploadedAssetUrl });
        } else if (coverImage && coverImage.startsWith("http")) {
          await updateCoverImageStatus(res.id, coverImage);
          await updateProject(workspaceSlug.toString(), res.id, { cover_image_url: coverImage });
        }
        // The project is there by now, so what is wrong with its details is only reported
        if (Object.values(details).some(Boolean))
          await updateProfile(workspaceSlug.toString(), res.id, details).catch((failure) =>
            setToast({
              type: "warning",
              title: localText("The project was created without its details"),
              message: getDetailsError(failure),
            })
          );
        setToast({
          type: "success",
          title: t("success"),
          message: t("project_created_successfully"),
        });

        if (setToFavorite) {
          handleAddToFavorites(res.id);
        }
        return handleNextStep(res.id);
      })
      .catch((err) => {
        if (formData.template_id) {
          setTemplateError(err);
          return;
        }
        try {
          // Handle the new error format where codes are nested in arrays under field names
          const errorData = err?.data ?? {};

          const nameError = errorData.name?.includes("PROJECT_NAME_ALREADY_EXIST");
          const identifierError = errorData?.identifier?.includes("PROJECT_IDENTIFIER_ALREADY_EXIST");
          const nameSpecialCharError = errorData?.name?.includes("PROJECT_NAME_CANNOT_CONTAIN_SPECIAL_CHARACTERS");

          if (nameError || identifierError || nameSpecialCharError) {
            if (nameError) {
              setToast({
                type: "error",
                title: t("toast.error"),
                message: t("project_name_already_taken"),
              });
            }

            if (identifierError) {
              setToast({
                type: "error",
                title: t("toast.error"),
                message: t("project_identifier_already_taken"),
              });
            }

            if (nameSpecialCharError) {
              setToast({
                type: "error",
                title: t("toast.error"),
                message: t("project_name_cannot_contain_special_characters"),
              });
            }
          } else {
            setToast({
              type: "error",
              title: t("toast.error"),
              message: t("something_went_wrong"),
            });
          }
        } catch (error) {
          // Fallback error handling if the error processing fails
          console.error("Error processing API error:", error);
          setToast({
            type: "error",
            title: t("toast.error"),
            message: t("something_went_wrong"),
          });
        }
      });
  };

  const handleClose = () => {
    onClose();
    setShouldAutoSyncIdentifier(true);
    setTimeout(() => {
      reset();
    }, 300);
  };

  return (
    <FormProvider {...methods}>
      <div className="flex min-h-0 flex-1 flex-col">
        <div className="flex min-h-0 flex-1 flex-col p-3">
          <ProjectCreateHeader handleClose={handleClose} isMobile={isMobile} />
          <form id={formId} onSubmit={handleSubmit(onSubmit)} className="flex min-h-0 flex-1 flex-col px-3">
            {/* the fields scroll under the cover so the action row stays pinned */}
            <div className="-mx-0.5 mt-8.5 min-h-0 flex-1 space-y-6 overflow-y-auto px-0.5 pt-0.5 pb-5">
              <ProjectTemplatePicker workspace={workspaceSlug} />
              <ProjectCommonAttributes
                setValue={setValue}
                isMobile={isMobile}
                shouldAutoSyncIdentifier={shouldAutoSyncIdentifier}
                setShouldAutoSyncIdentifier={setShouldAutoSyncIdentifier}
              />
              <ProjectAttributes isMobile={isMobile} />
              <ProjectDetailFields
                workspaceSlug={workspaceSlug.toString()}
                values={details}
                onChange={changeDetails}
                isShort
              />
              <TemplateError error={templateError} />
            </div>
          </form>
        </div>
        <ProjectCreateButtons handleClose={handleClose} formId={formId} />
      </div>
    </FormProvider>
  );
});
