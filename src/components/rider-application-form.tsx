import * as ImagePicker from 'expo-image-picker';
import { Image } from 'expo-image';
import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { AdminButton, AdminIcon, FieldGroup, FieldLabel, FilterChips, GroupInput, GroupItem } from '@/components/kit';
import { Txt } from '@/components/ui';
import { Radius, Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { useAuth } from '@/lib/auth';
import { AREA_OPTIONS, toDistrict } from '@/lib/format';
import { useI18n } from '@/lib/i18n';
import { uploadRiderPhoto } from '@/lib/rider';
import { accountPhone } from '@/lib/pin';
import { errorKey, supabase } from '@/lib/supabase';

/**
 * Collects what we need to vet a rider. Creates the rider profile first when `createProfile` is set
 * (new sign-ups), otherwise submits or resubmits the application for an existing rider profile.
 */
export function RiderApplicationForm({ createProfile }: { createProfile: boolean }) {
  const { t } = useI18n();
  const { session, profile, application, refresh } = useAuth();
  const [name, setName] = useState(profile?.full_name ?? '');
  const [idNumber, setIdNumber] = useState(application?.id_number ?? '');
  const [plate, setPlate] = useState(application?.plate ?? '');
  const [district, setDistrict] = useState<string>(toDistrict(application?.district ?? profile?.district));
  const [photo, setPhoto] = useState<ImagePicker.ImagePickerAsset | null>(null);
  const [face, setFace] = useState<ImagePicker.ImagePickerAsset | null>(null);
  const [agree, setAgree] = useState(false);
  const [error, setError] = useState<string>();
  const [saving, setSaving] = useState(false);

  async function pickPhoto() {
    const result = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], quality: 0.6, allowsEditing: true });
    if (!result.canceled) setPhoto(result.assets[0]);
  }

  async function pickFace() {
    const result = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], quality: 0.6, allowsEditing: true, aspect: [1, 1] });
    if (!result.canceled) setFace(result.assets[0]);
  }

  async function submit() {
    const userId = session?.user.id;
    if (!userId) return;
    // The ID number and ID photo are optional for now; when given, the ID number must be 3+ characters.
    const id = idNumber.trim();
    if ((createProfile && name.trim().length < 2) || (id.length > 0 && id.length < 3) || plate.trim().length < 2) {
      setError(t('rf.missingFields'));
      return;
    }
    if (!face && !profile?.photo_path) {
      setError(t('rf.missingFace'));
      return;
    }
    if (!agree) {
      setError(t('rf.mustAgree'));
      return;
    }
    setError(undefined);
    setSaving(true);
    try {
      if (createProfile) {
        const { error: e } = await supabase
          .from('profiles')
          .insert({ id: userId, role: 'rider', full_name: name.trim(), phone: accountPhone(session.user), district });
        if (e) throw e;
      }

      if (face) await uploadRiderPhoto(userId, face, profile?.photo_path ?? null);

      let photoPath = application?.id_photo_path ?? null;
      if (photo) {
        const body = await (await fetch(photo.uri)).arrayBuffer();
        const ext = photo.mimeType === 'image/png' ? 'png' : 'jpg';
        photoPath = `${userId}/id.${ext}`;
        const { error: e } = await supabase.storage
          .from('rider-ids')
          .upload(photoPath, body, { contentType: photo.mimeType ?? 'image/jpeg', upsert: true });
        if (e) throw e;
      }

      const fields = { id_number: id || null, plate: plate.trim().toUpperCase(), district, id_photo_path: photoPath, status: 'pending' as const };
      const { error: e } = application
        ? await supabase.from('rider_applications').update(fields).eq('user_id', userId)
        : await supabase.from('rider_applications').insert({ user_id: userId, ...fields });
      if (e) throw e;

      await refresh();
    } catch (e) {
      setError(t(errorKey(e)));
    } finally {
      setSaving(false);
    }
  }

  const theme = useTheme();
  return (
    <View style={{ gap: Spacing.three }}>
      <PhotoPicker
        label={t('rf.facePhoto')}
        asset={face}
        onPress={pickFace}
        round
        title={face ? t('rf.photoChosen') : profile?.photo_path ? t('rf.photoExists') : t('rf.photoAdd')}
        hint={face ? t('rf.photoChange') : t('rf.faceHint')}
      />

      <FieldGroup>
        {createProfile ? (
          <GroupInput label={t('rf.fullName')} value={name} onChangeText={setName} autoComplete="name" placeholder={t('rf.fullNamePh')} />
        ) : null}
        <GroupInput label={t('rf.plate')} value={plate} onChangeText={setPlate} autoCapitalize="characters" placeholder={t('rf.platePh')} />
        <GroupItem label={t('rf.workDistrict')}>
          <FilterChips options={AREA_OPTIONS} value={district} onChange={setDistrict} />
        </GroupItem>
      </FieldGroup>

      <FieldLabel text={t('rf.optional')} />
      <View style={styles.optional}>
        <View style={{ flex: 1 }}>
          <FieldGroup style={{ flex: 1 }}>
            <GroupInput label={t('rf.idNumber')} value={idNumber} onChangeText={setIdNumber} placeholder={t('rf.idPh')} />
          </FieldGroup>
        </View>
        <View style={{ flex: 1 }}>
          <PhotoPicker
            label={t('rf.idPhoto')}
            asset={photo}
            onPress={pickPhoto}
            compact
            title={photo ? t('rf.photoChosen') : application?.id_photo_path ? t('rf.photoExists') : t('rf.photoAdd')}
            hint={photo ? t('rf.photoChange') : t('rf.photoHint')}
          />
        </View>
      </View>

      <Pressable
        accessibilityRole="checkbox"
        accessibilityState={{ checked: agree }}
        accessibilityLabel={t('rf.agree')}
        onPress={() => setAgree((a) => !a)}
        style={styles.agree}>
        <View style={[styles.box, agree ? { backgroundColor: theme.ink, borderColor: theme.ink } : { borderColor: theme.border, backgroundColor: theme.surface }]}>
          {agree ? <Txt style={[styles.tick, { color: theme.onInk }]}>✓</Txt> : null}
        </View>
        <Txt style={styles.agreeText}>{t('rf.agree')}</Txt>
      </Pressable>

      {error ? (
        <Txt color="danger" style={styles.small} accessibilityRole="alert">
          {error}
        </Txt>
      ) : null}
      <AdminButton title={t('rf.submit')} onPress={submit} loading={saving} />
    </View>
  );
}

/** A dashed "add a photo" row (or, `compact`, a dashed tile). */
function PhotoPicker({
  label,
  asset,
  onPress,
  title,
  hint,
  round = false,
  compact = false,
}: {
  label: string;
  asset: ImagePicker.ImagePickerAsset | null;
  onPress: () => void;
  title: string;
  hint: string;
  round?: boolean;
  compact?: boolean;
}) {
  const theme = useTheme();
  const thumb = round ? styles.thumbRound : styles.thumb;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${label}: ${title}`}
      onPress={onPress}
      style={({ pressed }) => [
        compact ? styles.uploadTile : styles.upload,
        { borderColor: theme.starEmpty, backgroundColor: theme.surface, opacity: pressed ? 0.8 : 1 },
      ]}>
      {asset ? (
        <Image source={{ uri: asset.uri }} style={thumb} contentFit="cover" />
      ) : (
        <View style={[thumb, styles.placeholder, { backgroundColor: theme.sand }]}>
          <AdminIcon name="camera" size={20} color={theme.text} />
        </View>
      )}
      <View style={{ flex: compact ? undefined : 1, gap: 2 }}>
        {compact ? <FieldLabel text={label} /> : <Txt style={styles.pickTitle}>{label}</Txt>}
        <Txt style={compact ? styles.pickSmall : styles.small} variant={compact ? 'body' : 'muted'} numberOfLines={compact ? 2 : undefined}>
          {compact ? title : `${title} · ${hint}`}
        </Txt>
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  small: { fontSize: 13, lineHeight: 18 },
  upload: { flexDirection: 'row', alignItems: 'center', gap: Spacing.three - 4, borderWidth: 1.5, borderStyle: 'dashed', borderRadius: Radius.card, padding: Spacing.three, minHeight: 84 },
  uploadTile: { flex: 1, gap: Spacing.two, borderWidth: 1.5, borderStyle: 'dashed', borderRadius: Radius.card, padding: Spacing.three - 4, minHeight: 64 },
  thumb: { width: 44, height: 44, borderRadius: 12 },
  thumbRound: { width: 56, height: 56, borderRadius: 28 },
  placeholder: { alignItems: 'center', justifyContent: 'center' },
  pickTitle: { fontSize: 16, lineHeight: 22, fontWeight: '700' },
  pickSmall: { fontSize: 13, lineHeight: 18, fontWeight: '600' },
  optional: { flexDirection: 'row', gap: Spacing.three - 4, alignItems: 'stretch' },
  agree: { flexDirection: 'row', alignItems: 'center', gap: Spacing.three - 4, minHeight: 44 },
  box: { width: 24, height: 24, borderRadius: 7, borderWidth: 2, alignItems: 'center', justifyContent: 'center' },
  tick: { fontSize: 13, lineHeight: 15, fontWeight: '700' },
  agreeText: { flex: 1, fontSize: 14, lineHeight: 20 },
});
