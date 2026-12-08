import {newsletterEventPlan} from './newsletter.mjs';
import {stadiumLayoutSettings, stadiumVisibleArticles} from './stadium-layout.mjs';

export function prepareStadiumCalendar(issue, calendar, articles) {
  const articleEvents = stadiumVisibleArticles(issue, articles).flatMap(article => {
    const event = article.event_snapshot;
    if (article.status !== 'ready' || article.kind !== 'event' || !event?.date) return [];
    return [{...event, title:article.title, source:'editorial', articleId:article.id}];
  });
  const plan = newsletterEventPlan([...calendar.events, ...articleEvents], issue.publishes_on, stadiumLayoutSettings(issue));
  return {
    sourceUrl:calendar.sourceUrl,
    from:plan.from,
    until:plan.until,
    total:plan.total,
    events:plan.events.map(({title,date,end_date,time,location,category,url,articleId,image}) => ({
      title,date,end_date,time,location,category,url,articleId,
      ...(image?.photo_url?.startsWith('https://') ? {image:{photo_url:image.photo_url,alt:image.alt || ''}} : {}),
    })),
  };
}
