// Check persisted ownership before dispatch: payload kind/issue IDs are not authority.
export async function authorizeSuiteEditorial(db,body,hasArea){
 const kinds=['stadium','newsletter'].filter(hasArea),deny=()=>{throw Object.assign(new Error('Keine Berechtigung für diese redaktionelle Komponente.'),{status:403});};
 if(!kinds.length)deny();
 const action=body.action;
 if(action==='editorial_list'||action==='editorial_team_photos'||action==='editorial_events')return kinds;
 if(action==='editorial_cover_defaults'||action==='editorial_save_cover_defaults'){if(!kinds.includes('stadium'))deny();return kinds;}
 if(action==='editorial_newsletter_source'||action==='editorial_newsletter_stadium_archive'||action==='editorial_newsletter_stadium_cover'||action==='editorial_newsletter_subscribers'){if(!kinds.includes('newsletter'))deny();return kinds;}
 const read=async query=>{const {data,error}=await query;if(error||!data)deny();return data;};
 const checkIssue=async id=>{const issue=await read(db.from('editorial_issues').select('id,kind').eq('id',id).maybeSingle());if(!kinds.includes(issue.kind))deny();};
 if(action==='editorial_save_issue'){
  if(!kinds.includes(body.kind))deny();if(body.id)await checkIssue(body.id);return kinds;
 }
 // Existing articles can never be redirected to a different issue by sending issueId.
 const articleActions=['editorial_remove_event','editorial_approve_article','editorial_waive_article','editorial_delete_article','editorial_save_article','editorial_revisions','editorial_sports'];
 let found=false;
 if(articleActions.includes(action)&&body.id){const article=await read(db.from('editorial_articles').select('issue_id').eq('id',body.id).maybeSingle());await checkIssue(article.issue_id);if(body.issueId&&body.issueId!==article.issue_id)deny();found=true;}
 if(body.issueId){await checkIssue(body.issueId);found=true;}
 if(!found)deny();
 return kinds;
}
