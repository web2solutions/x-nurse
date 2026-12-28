import { useState } from 'react';
import { Camera } from 'lucide-react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ApiFailure, type MealProposalView } from '@x-nurse/contracts';
import {
  Button, Dialog, Field, Input,
} from '@x-nurse/ui';
import { api } from '../../api';
import { redrawPhoto } from '../inventory-label-photo';
import { useToken } from '../training-hooks';
import { photoCopy } from './copy';
import { say } from '../../say';

/** Photographs of food need less detail than a label, and fit the usual request body. */
const photoSize = { maxSide: 1280, maxBytes: 700 * 1024 };

const reasonOf = (error: unknown): string => {
  const code = error instanceof ApiFailure ? error.code : '';
  return photoCopy.failures[code] ?? photoCopy.failures.unreadable!;
};

/**
 * The notice, the photo, and the reading (021/FR-010 to FR-015). What the reader saw goes to the
 * open meal as a draft; this dialog saves nothing.
 */
export function MealPhoto({ onProposal, onClose }: {
  onProposal: (foods: MealProposalView['foods']) => void;
  onClose: () => void;
}) {
  const token = useToken();
  const client = useQueryClient();
  const queryKey = ['nutrition-meal-photo', token];
  const access = useQuery({ queryKey, queryFn: () => api.mealPhotoAccess(token) });
  const [empty, setEmpty] = useState(false);
  const accept = useMutation({
    mutationFn: (accepted: boolean) => api.acceptMealPhoto(token, accepted),
    onSuccess: (view) => client.setQueryData(queryKey, view),
  });
  const read = useMutation({
    mutationFn: async (file: File) => api.proposeMeal(token, await redrawPhoto(file, photoSize)),
    onSettled: () => client.invalidateQueries({ queryKey }),
  });
  const { data } = access;
  const search = (
    <Button variant="outline" data-testid="photo-search" onClick={onClose}>{say('Buscar alimentos')}</Button>
  );

  const body = () => {
    if (access.isError) {
      return (
        <div role="alert" className="space-y-3 text-sm">
          <p>{photoCopy.failures.meal_reader_unavailable}</p>
          {search}
        </div>
      );
    }
    if (data === undefined) {
      return <p role="status" className="text-sm text-muted">{say('Abrindo…')}</p>;
    }
    if (!data.available || (data.accepted && data.left === 0)) {
      const reason = data.available ? 'daily_limit' : 'meal_reader_unavailable';
      return (
        <div role="alert" data-testid="photo-unavailable" className="space-y-3 text-sm">
          <p>{photoCopy.failures[reason]}</p>
          {search}
        </div>
      );
    }
    if (!data.accepted) {
      return (
        <div className="space-y-4 text-sm" data-testid="photo-notice">
          <ul className="list-disc space-y-2 pl-5">
            {photoCopy.notice.map((line) => <li key={line}>{line}</li>)}
          </ul>
          <div className="flex flex-wrap gap-2">
            <Button data-testid="photo-accept" disabled={accept.isPending} onClick={() => accept.mutate(true)}>{say('Aceitar e continuar')}</Button>
            <Button variant="ghost" onClick={onClose}>{say('Agora não')}</Button>
          </div>
        </div>
      );
    }
    return (
      <div className="space-y-4 text-sm">
        <Field label={say('Foto do prato')} hint={photoCopy.hint}>
          {(id) => (
            <Input
              id={id}
              type="file"
              accept="image/*"
              data-testid="photo-file"
              disabled={read.isPending}
              onChange={(event) => {
                const file = event.target.files?.[0];
                setEmpty(false);
                if (file !== undefined) {
                  // Passed here, not to the hook: a dialog closed meanwhile proposes nothing.
                  read.mutate(file, {
                    onSuccess: ({ foods }) => (
                      foods.length === 0 ? setEmpty(true) : onProposal(foods)
                    ),
                  });
                }
              }}
            />
          )}
        </Field>
        <p role="status">{read.isPending ? say('Lendo a foto…') : `${data.left === 1 ? say('Resta 1 foto') : `${say('Restam ')}${data.left} fotos`} hoje.`}</p>
        {read.isError || empty ? (
          <div role="alert" className="space-y-3 rounded-lg border border-border bg-elevated p-3">
            <p>{read.isError ? reasonOf(read.error) : photoCopy.nothing}</p>
            {search}
          </div>
        ) : null}
        <p className="text-muted">{photoCopy.limits}</p>
        <Button variant="ghost" size="sm" data-testid="photo-withdraw" disabled={accept.isPending} onClick={() => accept.mutate(false)}>{say('Desligar a leitura de foto')}</Button>
      </div>
    );
  };
  return (
    <Dialog key="meal-photo" open onClose={onClose} title={say('Registrar por foto')}>
      <div className="space-y-3">
        <Camera className="size-6 text-primary-text" aria-hidden />
        {body()}
        {accept.isError ? <p role="alert" className="text-sm text-danger">{say('Não foi possível salvar a sua escolha. Tente de novo.')}</p> : null}
      </div>
    </Dialog>
  );
}
