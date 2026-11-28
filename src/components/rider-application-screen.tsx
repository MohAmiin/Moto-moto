import { useEffect, useState } from 'react';
import { Linking, StyleSheet, View } from 'react-native';

import { BrandLogo } from '@/components/brand-logo';
import { useSupportPhone } from '@/components/contact-jareeye';
import { AdminButton, AdminScreen, Badge, InfoLine, Notice, Panel, SectionTitle } from '@/components/kit';
import { DeleteAccount } from '@/components/delete-account';
import { PhoneCheck } from '@/components/phone-check';
import { Preferences } from '@/components/preferences';
import { RiderApplicationForm } from '@/components/rider-application-form';
import { LinkButton, Txt } from '@/components/ui';
import { telUrl } from '@/lib/call-log';
import { Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { useAuth } from '@/lib/auth';
import { formatPhone } from '@/lib/format';
import { useI18n } from '@/lib/i18n';
import { fetchRequirePhoneCheck } from '@/lib/rider';
import { formatDate } from '@/lib/dates';

/**
 * A rider who isn't approved yet: the application form (first time, or to resubmit after a rejection),
 * or the pending status with the steps left. The phone-check step only shows while admins require it
 * ("Require phone check for riders" in admin Settings, off by default).
 */
export function RiderApplicationScreen() {
  const { t, locale } = useI18n();
  const { profile, application, signOut } = useAuth();
  const [phoneCheck, setPhoneCheck] = useState<boolean>();
  const supportPhone = useSupportPhone();
  useEffect(() => {
    let active = true;
    fetchRequirePhoneCheck().then((on) => {
      if (active) setPhoneCheck(on);
    });
    return () => {
      active = false;
    };
  }, []);
  if (!profile) return null;

  const footer = (
    <>
      <AdminButton title={t('ct.callOffice')} kind="outline" icon="phone" onPress={() => Linking.openURL(telUrl(supportPhone))} />
      <View style={{ alignItems: 'center' }}>
        <LinkButton title={t('common.signOut')} onPress={signOut} />
      </View>
      <Preferences />
      <DeleteAccount />
    </>
  );
  const top = (title: string) => (
    <View style={styles.top}>
      <BrandLogo variant="mark" on="light" style={styles.mark} />
      <Txt style={styles.title} accessibilityRole="header">
        {title}
      </Txt>
    </View>
  );

  if (!application || application.status === 'rejected') {
    const rejected = application?.status === 'rejected';
    return (
      <AdminScreen edges={['top', 'bottom']}>
        {top(t(rejected ? 'rx.rejectedTitle' : 'rider.completeTitle'))}
        {rejected ? (
          <Notice icon="attention" tone="danger" title={t('rx.rejectedNotice')} body={t('rx.rejectedNext')} />
        ) : (
          <Txt variant="muted" style={styles.intro}>
            {t('rider.completeSub')}
          </Txt>
        )}
        <RiderApplicationForm createProfile={false} />
        {footer}
      </AdminScreen>
    );
  }

  // Pending: sent, the phone check (only while required), then the admin's decision.
  const verified = !!application.phone_verified_at && application.phone_verified_number === profile.phone;
  const showPhoneStep = phoneCheck === true;
  const readyForApproval = verified || phoneCheck === false;
  const sent = formatDate(application.created_at, locale, { day: 'numeric', month: 'short' });
  return (
    <AdminScreen edges={['top', 'bottom']}>
      {top(t('rx.gotApplication'))}
      <Badge tone="accent" label={t('rx.underReview')} />
      <Txt variant="muted" style={styles.intro}>
        {t(phoneCheck === false ? 'rx.pendingIntroNoCheck' : 'rx.pendingIntro')}
      </Txt>

      <Panel style={styles.timeline}>
        <Step done title={t('rx.stepSent')} body={t('rx.stepSentBody', { date: sent })} />
        {showPhoneStep ? (
          <Step done={verified} current={!verified} title={t('rider.verifyTitle')} body={verified ? t('rider.verifyDone') : t('rx.stepPhoneBody', { phone: formatPhone(profile.phone) })}>
            {verified ? null : <PhoneCheck />}
          </Step>
        ) : null}
        <Step current={readyForApproval} title={t('rx.stepApproval')} body={t(phoneCheck === false && !verified ? 'rx.stepApprovalNoCheck' : readyForApproval ? 'rx.stepApprovalReady' : 'rx.stepApprovalWait')} last />
      </Panel>

      <SectionTitle title={t('adm.details')} />
      <Panel>
        <InfoLine label={t('common.name')} value={profile.full_name} />
        <InfoLine label={t('common.phoneShort')} value={formatPhone(profile.phone)} />
        <InfoLine label={t('common.plate')} value={application.plate} />
        <InfoLine label={t('common.district')} value={application.district} last />
      </Panel>
      {footer}
    </AdminScreen>
  );
}

function Step({
  title,
  body,
  done = false,
  current = false,
  last = false,
  children,
}: {
  title: string;
  body: string;
  done?: boolean;
  current?: boolean;
  last?: boolean;
  children?: React.ReactNode;
}) {
  const theme = useTheme();
  // Done: ink circle with a tick. Current: orange ring. Still to come: grey ring.
  return (
    <View style={styles.step}>
      <View style={styles.rail}>
        <View
          style={[
            styles.dot,
            done
              ? { backgroundColor: theme.ink, borderColor: theme.ink }
              : { borderColor: current ? theme.primary : theme.starEmpty, borderWidth: current ? 3 : 2 },
          ]}>
          {done ? <Txt style={[styles.tick, { color: theme.onInk }]}>✓</Txt> : null}
        </View>
        {!last ? <View style={[styles.line, { backgroundColor: done ? theme.ink : theme.sand2 }]} /> : null}
      </View>
      <View style={{ flex: 1, gap: Spacing.two, paddingBottom: last ? 0 : Spacing.four - 4 }}>
        <View style={{ gap: 2 }}>
          <Txt style={[styles.stepTitle, !done && !current && { color: theme.textSecondary }]}>{title}</Txt>
          <Txt variant="muted" style={styles.small}>
            {body}
          </Txt>
        </View>
        {children}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  top: { gap: Spacing.three, paddingTop: Spacing.three },
  mark: { height: 44 },
  title: { fontSize: 30, lineHeight: 36, fontWeight: '700', letterSpacing: -0.5 },
  intro: { fontSize: 15, lineHeight: 22 },
  timeline: { padding: Spacing.four - 4 },
  step: { flexDirection: 'row', alignItems: 'stretch', gap: Spacing.three - 2 },
  rail: { alignItems: 'center', width: 26 },
  dot: { width: 26, height: 26, borderRadius: 13, borderWidth: 2, alignItems: 'center', justifyContent: 'center' },
  tick: { fontSize: 13, lineHeight: 15, fontWeight: '700' },
  line: { width: 2, flex: 1, marginVertical: 4, borderRadius: 1 },
  stepTitle: { fontSize: 16, lineHeight: 22, fontWeight: '700' },
  small: { fontSize: 13, lineHeight: 18 },
});
