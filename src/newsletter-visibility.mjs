export function newsletterArticleKey(article, index, source) {
  return `${source}:${article.id || `beitrag-${index+1}`}`;
}

export const newsletterLayoutHidden = (snapshot, key) => snapshot.newsletter_settings?.layoutHidden?.includes(key) ?? false;

export function newsletterItemHidden(snapshot, item, key = item.layoutKey) {
  return newsletterLayoutHidden(snapshot,key) || (item.kind === 'event' && newsletterLayoutHidden(snapshot,'block:announcements'));
}

export function newsletterVisibleArticles(snapshot, articles, source = 'own') {
  let index = 0;
  return articles.filter(article => {
    const key = newsletterArticleKey(article,index,source);
    if (article.status !== 'waived') index++;
    return !newsletterItemHidden(snapshot,article,key);
  });
}

export function newsletterVisibleSnapshot(snapshot) {
  if (!snapshot.newsletter_settings?.layoutHidden?.length) return snapshot;
  const selection = snapshot.newsletter_selection;
  return {...snapshot,
    ...(snapshot.newsletter_settings.banners ? {newsletter_settings:{...snapshot.newsletter_settings,
      banners:snapshot.newsletter_settings.banners.filter(block=>!newsletterLayoutHidden(snapshot,'banner:'+block.id)),
    }} : {}),
    articles:newsletterVisibleArticles(snapshot,snapshot.articles || []),
    newsletter_selection:selection ? {...selection,articles:newsletterVisibleArticles(snapshot,selection.articles || [],'stadium')} : null,
    newsletter_calendar:newsletterLayoutHidden(snapshot,'block:announcements') ? null : snapshot.newsletter_calendar,
  };
}
