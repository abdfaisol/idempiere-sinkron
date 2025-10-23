export const getParameter = (user: any, paramName: string): string | null => {
  if (!user || !user.parameters || !Array.isArray(user.parameters)) {
    return null;
  }
  const param = user.parameters.find((p: any) => p.param_key === paramName);
  return param ? param.param_value : null;
};
