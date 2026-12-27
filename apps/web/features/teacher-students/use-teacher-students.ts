"use client";

import { useWriteAction } from '@/lib/api/write-owner';
import { onlineManager, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { assertWriteOnline } from "@/lib/api/write-outcome";
import { teacherStudentsQueryKeys } from "@/lib/query/keys";
import { teacherStudentsApi } from "./teacher-students.api";

const useRefreshStudents = () => {
  const queryClient = useQueryClient();
  return () => queryClient.invalidateQueries({ queryKey: teacherStudentsQueryKeys.all() });
};

export const useTeacherStudents = () =>
  useQuery({
    queryKey: teacherStudentsQueryKeys.all(),
    queryFn: teacherStudentsApi.getStudents,
    refetchOnWindowFocus: true,
  });

export const useCreateStudent = () => {
  const createStudentRequest = useWriteAction(teacherStudentsApi.createStudent);
  const refresh = useRefreshStudents();
  return useMutation({ mutationFn: createStudentRequest, onSuccess: refresh, gcTime: 0, retry: false });
};

export const useSetStudentActive = () => {
  const setActiveRequest = useWriteAction(teacherStudentsApi.setActive);
  const refresh = useRefreshStudents();
  return useMutation({ mutationFn: setActiveRequest, onSuccess: refresh });
};

export const useSetStudentAccess = () => {
  const setAccessRequest = useWriteAction(teacherStudentsApi.setAccess);
  const refresh = useRefreshStudents();
  return useMutation({ mutationFn: setAccessRequest, onSuccess: refresh });
};

export const useSchoolClasses = () => useQuery({ queryKey: teacherStudentsQueryKeys.classes(), queryFn: teacherStudentsApi.getClasses, refetchOnWindowFocus: true });
export const useUpdateSchoolClass = () => {
  const updateClassRequest = useWriteAction(teacherStudentsApi.updateClass);
  const refresh = useRefreshStudents();
  return useMutation({ mutationFn: updateClassRequest, onSuccess: refresh });
};
export const useSetStudentClass = () => {
  const setClassRequest = useWriteAction(teacherStudentsApi.setClass);
  const refresh = useRefreshStudents();
  return useMutation({ mutationFn: setClassRequest, onSuccess: refresh });
};
// A queued write can issue a password after the teacher has closed the screen.
const credentialWrite = {
  networkMode: "always", retry: false, gcTime: 0,
  onMutate: assertWriteOnline,
} as const;

export const useBulkCreateStudents = () => {
  const createStudentsRequest = useWriteAction(teacherStudentsApi.createStudents);
  const refresh = useRefreshStudents();
  // Show the one-time response even if the roster cannot be read again yet.
  return useMutation({ ...credentialWrite, mutationFn: createStudentsRequest, onSuccess: () => { void refresh(); } });
};
export const useResetStudentPassword = () => useMutation({ ...credentialWrite, mutationFn: useWriteAction(teacherStudentsApi.resetPassword) });
export const useDeleteSchoolClass = () => {
  const deleteClassRequest = useWriteAction(teacherStudentsApi.deleteClass);
  const refresh = useRefreshStudents();
  return useMutation({
    mutationFn: deleteClassRequest,
    onMutate: () => {
      if (!onlineManager.isOnline()) throw new Error("Нет сети. Проверьте класс и повторите удаление после подключения.");
    },
    onSettled: refresh,
    retry: false,
    networkMode: "always",
  });
};
export const useUpdateStudentNames = () => {
  const updateNamesRequest = useWriteAction(teacherStudentsApi.updateNames);
  const refresh = useRefreshStudents();
  return useMutation({ mutationFn: updateNamesRequest, onSuccess: refresh, onError: refresh, retry: false });
};
