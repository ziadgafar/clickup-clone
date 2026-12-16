// "contains this text" as a value for PostgREST's .or(): what the person typed is matched literally,
// so % _ , ( ) " and \ cannot act as wildcards or break out of the filter.
export const likeAnywhere = (text) =>
  `"%${text.replace(/[\\%_]/g, "\\$&").replace(/[\\"]/g, "\\$&")}%"`;
